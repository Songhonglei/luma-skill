#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 4 || ( $1 != backup && $1 != restore ) || -z $2 || -z $3 ]]; then
  printf 'Usage: bash %s backup|restore CONTEXT NAMESPACE SNAPSHOT_DIR\n' "$0" >&2
  exit 2
fi
action=$1
context=$2
namespace=$3
snapshot=$4
helper=skillhub-snapshot
storage_path=/var/lib/skillhub/storage

fail() { printf '%s\n' "$*" >&2; exit 1; }
kube() { kubectl --context "$context" --namespace "$namespace" "$@"; }
storage() { kube exec -i "$helper" -- sh -ec "$1"; }
postgres() { kube exec -i postgres-0 -c postgres -- sh -ec "$1"; }

checksum=(sha256sum)
if ! command -v sha256sum >/dev/null; then checksum=(shasum -a 256); fi
command -v "${checksum[0]}" >/dev/null || fail 'Install sha256sum or shasum to verify snapshots.'
write_checksums() {
  "${checksum[@]}" database.dump storage.tar source-namespace-uid server-image postgres-image
}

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

if [[ $action == restore ]]; then
  (cd -- "$snapshot" && write_checksums | cmp -s SHA256SUMS -) || fail 'Snapshot checksum verification failed.'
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

require_stopped
kube wait --for=condition=Ready pod/postgres-0 --timeout=120s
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
          readOnly: $([[ $action == backup ]] && printf true || printf false)
  volumes:
    - name: skills
      persistentVolumeClaim:
        claimName: skillhub-storage-pvc
EOF
cleanup() { kube delete pod "$helper" --ignore-not-found --timeout=30s; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
kube wait --for=condition=Ready "pod/$helper" --timeout=120s
require_stopped

if [[ $action == backup ]]; then
  mkdir -- "$snapshot"
  postgres 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null > "$snapshot/database.dump"
  storage "tar -cf - -C $storage_path ." </dev/null > "$snapshot/storage.tar"
  printf '%s\n' "$namespace_uid" > "$snapshot/source-namespace-uid"
  printf '%s\n' "$server_image" > "$snapshot/server-image"
  printf '%s\n' "$postgres_image" > "$snapshot/postgres-image"
  (cd -- "$snapshot" && write_checksums > SHA256SUMS)
  printf 'Snapshot saved to %s\n' "$snapshot"
  exit
fi

table_count=$(postgres "psql -AtX -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" \
  -c \"SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')\"" </dev/null)
[[ $table_count == 0 ]] || fail 'Restore requires an empty PostgreSQL database.'
storage "test -z \"\$(ls -A $storage_path)\"" </dev/null || fail 'Restore requires an empty skill storage PVC.'
postgres 'pg_restore --single-transaction --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$snapshot/database.dump"
# The PVC root can be owned by the storage driver. Keep its mode and timestamps.
storage "tar --no-same-owner --no-overwrite-dir -xf - -C $storage_path" < "$snapshot/storage.tar" ||
  fail 'Database restored but skills could not be extracted. Keep Server stopped and retry in a new empty target.'
printf 'Snapshot restored to %s. Start Server after reviewing the target configuration.\n' "$namespace"
