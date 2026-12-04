#!/usr/bin/env bash
set -euo pipefail
umask 077

usage() {
  printf 'Usage: bash %s backup|backup-managed|restore|restore-start CONTEXT NAMESPACE SNAPSHOT_DIR\n' "$0"
  printf '       bash %s verify SNAPSHOT_DIR\n' "$0"
  printf '       bash %s probe CONTEXT NAMESPACE\n' "$0"
}
action=${1:-}
case "$action:$#" in
  verify:2|probe:3|backup:4|backup-managed:4|restore:4|restore-start:4) ;;
  *) usage >&2; exit 2 ;;
esac
context=${2:-}
namespace=${3:-}
snapshot=${4:-}
helper=skillhub-snapshot
storage_path=/var/lib/skillhub/storage
stage=preflight
helper_created=false
probe_pid=
probe_log=
scaled=()
original_replicas=()

fail() { printf '%s\n' "$*" >&2; exit 1; }
kube() { kubectl --context "$context" --namespace "$namespace" "$@"; }
storage() { kube exec -i "$helper" -- sh -ec "$1"; }
postgres() { kube exec -i postgres-0 -c postgres -- sh -ec "$1"; }
phase() { stage=$1; printf '== %s ==\n' "$stage"; }

cleanup_helper() {
  if "$helper_created"; then
    kube delete pod "$helper" --ignore-not-found --timeout=30s || return "$?"
    helper_created=false
  fi
}

cleanup() {
  local result=$? i workload count
  if [[ $result != 0 ]]; then printf 'Snapshot operation stopped at %s.\n' "$stage" >&2; fi
  if [[ -n $probe_pid ]]; then
    kill "$probe_pid" 2>/dev/null || true
    wait "$probe_pid" 2>/dev/null || true
  fi
  if [[ -n $probe_log ]]; then rm -f -- "$probe_log"; fi
  cleanup_helper || result=1
  for ((i=${#scaled[@]}-1; i>=0; i--)); do
    workload=${scaled[i]}
    count=${original_replicas[i]}
    if ! kube scale "deployment/$workload" --current-replicas=0 --replicas="$count"; then
      printf 'Could not restore %s to %s replicas. Inspect current replicas before resuming writes.\n' "$workload" "$count" >&2
      printf 'Context: %s, namespace: %s\n' "$context" "$namespace" >&2
      result=1
    fi
  done
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

probe_web() {
  phase verify-web
  local port="" status="" deadline
  command -v curl >/dev/null || fail 'Install curl before probing the Web API.'
  kube rollout status deployment/skillhub-web --timeout=300s
  deadline=$((SECONDS+60))
  probe_log=$(mktemp)
  kube port-forward --address 127.0.0.1 service/skillhub-web :80 > "$probe_log" 2>&1 &
  probe_pid=$!
  while ((SECONDS < deadline)); do
    if ! kill -0 "$probe_pid" 2>/dev/null; then
      fail 'Web port-forward stopped. Check Pod events and permission to open a port-forward.'
    fi
    port=$(sed -n 's/^Forwarding from 127\.0\.0\.1:\([0-9][0-9]*\) -> 80$/\1/p' "$probe_log" | head -n 1)
    if [[ -n $port ]]; then
      status=$(curl --silent --noproxy '*' --max-time 3 -o /dev/null -w '%{http_code}' \
        "http://127.0.0.1:$port/api/v1/auth/providers") || true
      if [[ $status == 200 ]]; then
        printf 'Web API returned HTTP 200 in %s.\n' "$namespace"
        return
      fi
    fi
    sleep 1
  done
  fail "Web API did not return HTTP 200 (last status: ${status:-unavailable}). Inspect the target; run probe again after fixing it."
}

if [[ $action != verify ]]; then
  [[ -n $context && -n $namespace ]] || fail 'Provide an explicit context and namespace.'
  if [[ $action == probe ]]; then probe_web; exit; fi
fi

checksum=(sha256sum)
if ! command -v sha256sum >/dev/null; then checksum=(shasum -a 256); fi
command -v "${checksum[0]}" >/dev/null || fail 'Install sha256sum or shasum to verify snapshots.'
write_checksums() {
  "${checksum[@]}" database.dump storage.tar source-namespace-uid server-image postgres-image
}

verify_checksums() {
  (cd -- "$1" && write_checksums | cmp -s SHA256SUMS -) || fail 'Snapshot checksum verification failed.'
}
if [[ $action == verify ]]; then
  verify_checksums "$2"
  printf 'Snapshot checksum verified.\n'
  exit
fi

[[ -n $snapshot ]] || fail 'Provide a snapshot directory.'
if [[ $action == restore-start ]] && ! command -v curl >/dev/null; then
  fail 'Install curl before starting a managed restore.'
fi
restoring=false
if [[ $action == restore || $action == restore-start ]]; then
  restoring=true
  phase verify-snapshot
  verify_checksums "$snapshot"
fi

namespace_uid=$(kube get namespace "$namespace" -o jsonpath='{.metadata.uid}')
[[ -n $namespace_uid ]] || fail 'Could not identify the namespace.'
layout=$(kube get deployment skillhub-server -o jsonpath='{.metadata.labels.app\.kubernetes\.io/deployment}')
provider=$(kube get configmap skillhub-config -o jsonpath='{.data.skillhub-storage-provider}')
base_path=$(kube get configmap skillhub-config -o jsonpath='{.data.storage-base-path}')
[[ $layout == with-infra && $provider == local && $base_path == "$storage_path" ]] ||
  fail 'This snapshot command requires the Kustomize with-infra deployment and local skill storage.'

require_stopped() {
  local workload replicas pods
  for workload in skillhub-server skillhub-github-sync; do
    replicas=$(kube get deployment "$workload" --ignore-not-found -o jsonpath='{.spec.replicas}')
    pods=$(kube get pods -l "app.kubernetes.io/name=$workload" -o name)
    [[ ( -z $replicas || $replicas == 0 ) && -z $pods ]] ||
      fail "Scale $workload to zero and wait for its Pods to terminate before continuing."
  done
}

server_image=$(kube get deployment skillhub-server -o jsonpath='{.spec.template.spec.containers[?(@.name=="server")].image}')
postgres_image=$(kube get statefulset postgres -o jsonpath='{.spec.template.spec.containers[?(@.name=="postgres")].image}')
[[ -n $server_image && -n $postgres_image ]] || fail 'Server or PostgreSQL image is missing.'

if "$restoring"; then
  [[ $(cat "$snapshot/source-namespace-uid") != "$namespace_uid" ]] ||
    fail 'Restore requires a different namespace from the source.'
  [[ $(cat "$snapshot/server-image") == "$server_image" &&
     $(cat "$snapshot/postgres-image") == "$postgres_image" ]] ||
    fail 'Restore with the Server and PostgreSQL image references recorded in the snapshot.'
  bootstrap=$(kube get configmap skillhub-config -o jsonpath='{.data.bootstrap-admin-enabled}')
  [[ $bootstrap == false ]] || fail 'Disable bootstrap-admin-enabled in the target ConfigMap before restoring.'
else
  [[ ! -e $snapshot && ! -L $snapshot ]] || fail 'Choose a new snapshot directory.'
fi

kube wait --for=condition=Ready pod/postgres-0 --timeout=120s
if [[ $action == backup-managed ]]; then
  phase pause-writers
  for workload in skillhub-github-sync skillhub-server; do
    replicas=$(kube get deployment "$workload" --ignore-not-found -o jsonpath='{.spec.replicas}')
    if [[ -n $replicas && $replicas != 0 ]]; then
      kube scale "deployment/$workload" --current-replicas="$replicas" --replicas=0
      scaled+=("$workload")
      original_replicas+=("$replicas")
    fi
    kube wait --for=delete pod -l "app.kubernetes.io/name=$workload" --timeout=120s
  done
fi
require_stopped
phase prepare-storage
pull_policy=$(kube get deployment skillhub-server -o jsonpath='{.spec.template.spec.containers[?(@.name=="server")].imagePullPolicy}')

# Creating a named Pod reserves the namespace for this operation. Never delete a Pod from a failed create.
kube create -f - <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: $helper
spec:
  restartPolicy: Never
  terminationGracePeriodSeconds: 1
  automountServiceAccountToken: false
  securityContext:
    runAsUser: 100
    runAsGroup: 101
    fsGroup: 101
    fsGroupChangePolicy: OnRootMismatch
  containers:
    - name: storage
      image: "$server_image"
      imagePullPolicy: "${pull_policy:-IfNotPresent}"
      command: ["sleep", "infinity"]
      volumeMounts:
        - name: skills
          mountPath: $storage_path
          readOnly: $("$restoring" && printf false || printf true)
  volumes:
    - name: skills
      persistentVolumeClaim:
        claimName: skillhub-storage-pvc
EOF
helper_created=true
kube wait --for=condition=Ready "pod/$helper" --timeout=120s
require_stopped

if ! "$restoring"; then
  phase write-snapshot
  mkdir -- "$snapshot"
  postgres 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null > "$snapshot/database.dump"
  storage "tar -cf - -C $storage_path ." </dev/null > "$snapshot/storage.tar"
  printf '%s\n' "$namespace_uid" > "$snapshot/source-namespace-uid"
  printf '%s\n' "$server_image" > "$snapshot/server-image"
  printf '%s\n' "$postgres_image" > "$snapshot/postgres-image"
  (cd -- "$snapshot" && write_checksums > SHA256SUMS)
  verify_checksums "$snapshot"
  printf 'Snapshot saved to %s\n' "$snapshot"
  exit
fi

phase check-empty-target
if [[ $action == restore-start ]]; then
  claims=(postgres-data-postgres-0 redis-data-redis-0 skillhub-storage-pvc)
  for claim in "${claims[@]}"; do
    [[ $(kube get pvc "$claim" -o jsonpath='{.status.phase}') == Bound ]] ||
      fail "Target PVC is not Bound: $claim"
  done
  kube wait --for=condition=Ready pod/redis-0 --timeout=120s
  [[ $(kube exec redis-0 -c redis -- redis-cli DBSIZE) == 0 ]] ||
    fail 'Restore requires an empty bundled Redis instance.'
fi
table_count=$(postgres "psql -AtX -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" \
  -c \"SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')\"" </dev/null)
[[ $table_count == 0 ]] || fail 'Restore requires an empty PostgreSQL database.'
storage "test -z \"\$(ls -A $storage_path)\"" </dev/null || fail 'Restore requires an empty skill storage PVC.'
phase restore-data
postgres 'pg_restore --single-transaction --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$snapshot/database.dump"
# The PVC root can be owned by the storage driver. Keep its mode and timestamps.
storage "tar --no-same-owner --no-overwrite-dir -xf - -C $storage_path" < "$snapshot/storage.tar" ||
  fail 'Database restored but skills could not be extracted. Keep Server stopped and retry in a new empty target.'
if [[ $action == restore-start ]]; then
  cleanup_helper
  phase start-target
  printf 'Data import completed. If startup fails, repair the existing target and run probe.\n'
  kube scale deployment/skillhub-server --current-replicas=0 --replicas=1
  kube rollout status deployment/skillhub-server --timeout=300s
  probe_web
  printf 'Snapshot restored and Web API verified in %s.\n' "$namespace"
else
  printf 'Snapshot restored to %s. Start Server after reviewing the target configuration.\n' "$namespace"
fi
