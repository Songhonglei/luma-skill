#!/usr/bin/env bash
set -euo pipefail

if (( $# < 3 )); then
  printf 'Usage: %s PROJECT ENV_FILE COMPOSE_ARGS...\n' "$0" >&2
  exit 2
fi
project=$1
env_file=$2
shift 2
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
else
  compose=(docker-compose)
fi
exec "${compose[@]}" --project-name "$project" --env-file "$env_file" \
  -f "$root/compose.release.yml" -f "$root/compose.luma.yml" -f "$root/compose.pilot.yml" "$@"
