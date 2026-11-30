#!/usr/bin/env bash
set -euo pipefail

if (( $# != 3 )); then
  printf 'Usage: %s PROJECT ENV_FILE PRE_UPGRADE_SNAPSHOT\n' "$0" >&2
  exit 2
fi
project=$1
env_file=$2
snapshot=$3
root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
compose() { "$root/pilot-compose.sh" "$project" "$env_file" "$@"; }
sql() {
  compose exec -T postgres sh -ec +    'psql -AtX -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sh "$1"
}

# Restore refuses existing data and requires a different project from the source.
compose up -d --no-build --wait postgres
"$root/pilot-snapshot.sh" restore "$project" "$env_file" "$snapshot"
if [[ $(sql "SELECT max(installed_rank) FILTER (WHERE success) = max(installed_rank) AND max(version::int) = 125 FROM flyway_schema_history WHERE version IS NOT NULL") != t ]]; then
  printf 'This rehearsal requires a successful V125 snapshot.\n' >&2
  exit 1
fi

# V126 first creates its header table and then encounters this conflict.
# PostgreSQL and Flyway should roll back the preceding work in the same migration.
sql 'CREATE TABLE github_repository_snapshot_member (pilot_failure_marker integer)' >/dev/null
trap 'compose stop server skill-scanner redis postgres' EXIT
PILOT_FLYWAY_TARGET=126 compose up -d --no-build server
for (( attempt=1; attempt<=45; attempt++ )); do
  server_log=$(compose logs --no-color server)
  if [[ $server_log =~ github_repository_snapshot_member[^[:alnum:]]+already[[:space:]]exists ]]; then
    if [[ $(sql "SELECT to_regclass('github_repository_snapshot') IS NULL AND NOT EXISTS (SELECT 1 FROM flyway_schema_history WHERE version = '126')") != t ]]; then
      printf 'Failed V126 left a schema change or migration history entry.\n' >&2
      exit 1
    fi
    printf 'V126 failed on the injected conflict and left the V125 schema history intact.\n'
    exit 0
  fi
  sleep 2
done
printf 'Timed out waiting for the expected V126 migration failure.\n' >&2
exit 1
