#!/usr/bin/env bash
set -euo pipefail
umask 077

if (( $# != 4 )) || [[ $1 != backup && $1 != restore ]]; then
  printf 'Usage: %s backup|restore PROJECT ENV_FILE SNAPSHOT_DIR\n' "$0" >&2
  exit 2
fi
action=$1
project=$2
env_file=$3
snapshot=$4
root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
compose() { "$root/pilot-compose.sh" "$project" "$env_file" "$@"; }

running=$(compose ps --status running --services)
if [[ $'\n'${running}$'\n' == *$'\nserver\n'* || $'\n'${running}$'\n' == *$'\ngithub-sync\n'* ]]; then
  printf 'Stop Server and any GitHub Sync worker before taking or restoring a snapshot.\n' >&2
  exit 1
fi

storage() {
  compose run --rm --no-deps -T --user 0:0 --entrypoint sh server -ec "$1"
}

if ! storage 'test "$SKILLHUB_STORAGE_PROVIDER" = local'; then
  printf 'Snapshot requires local skill storage and a runnable Server image.\n' >&2
  exit 1
fi

if [[ $action == backup ]]; then
  mkdir "$snapshot"
  compose exec -T postgres sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$snapshot/database.dump"
  storage 'tar -cf - -C /var/lib/skillhub/storage .' > "$snapshot/storage.tar"
  printf '%s\n' "$project" > "$snapshot/source-project"
  (cd "$snapshot" && shasum -a 256 database.dump storage.tar source-project > SHA256SUMS)
  printf 'Snapshot saved to %s\n' "$snapshot"
  exit
fi

(cd "$snapshot" && shasum -a 256 -c SHA256SUMS)
if [[ $(cat "$snapshot/source-project") == "$project" ]]; then
  printf 'Restore requires a separate Compose project.\n' >&2
  exit 1
fi
table_count=$(compose exec -T postgres sh -ec 'psql -AtX -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()"')
if [[ $table_count != 0 ]]; then
  printf 'Restore requires an empty PostgreSQL database.\n' >&2
  exit 1
fi
storage 'test -z "$(ls -A /var/lib/skillhub/storage)"' || {
  printf 'Restore requires an empty skill storage volume.\n' >&2
  exit 1
}
compose exec -T postgres sh -ec 'pg_restore --single-transaction --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$snapshot/database.dump"
if ! storage 'tar -xf - -C /var/lib/skillhub/storage' < "$snapshot/storage.tar"; then
  printf 'Database restored but skill storage extraction failed. Retry with a new empty target.\n' >&2
  exit 1
fi
printf 'Snapshot restored to %s\n' "$project"
