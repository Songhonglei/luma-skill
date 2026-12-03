(
  set +x
  set -eu
  umask 077

  installer=docs/skillhub/.vitepress/theme/install-local.sh
  mode=${1:-}
  offline=${2:-}
  stage=preflight
  configured=false

  fail() {
    printf '%s\n' "$*" >&2
    stop 1
  }

  stop() {
    exit_code=$1
    printf 'Luma installation stopped at %s (exit %s).\n' "$stage" "$exit_code" >&2
    if [ "$configured" = true ]; then
      printf 'In %s, reuse .env.release and the same Docker context.\n' "$PWD" >&2
      printf 'Inspect: bash %s --ps or bash %s --logs\n' "$installer" "$installer" >&2
      printf 'After addressing the error: bash %s --resume%s\n' "$installer" "${offline:+ --offline}" >&2
    fi
    exit "$exit_code"
  }

  local_docker() {
    env -i PATH="$PATH" HOME="${HOME:-}" XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-}" \
      XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-}" SSH_AUTH_SOCK="${SSH_AUTH_SOCK:-}" \
      DOCKER_CONFIG="${DOCKER_CONFIG:-}" DOCKER_CONTEXT="${DOCKER_CONTEXT:-}" \
      DOCKER_HOST="${DOCKER_HOST:-}" \
      HTTP_PROXY="${HTTP_PROXY:-}" HTTPS_PROXY="${HTTPS_PROXY:-}" NO_PROXY="${NO_PROXY:-}" \
      http_proxy="${http_proxy:-}" https_proxy="${https_proxy:-}" no_proxy="${no_proxy:-}" \
      SSL_CERT_FILE="${SSL_CERT_FILE:-}" SSL_CERT_DIR="${SSL_CERT_DIR:-}" docker "$@"
  }

  usage="Usage: bash $installer [--prebuilt [--offline]|--resume [--offline]|--ps|--logs]"
  case "$mode" in ''|--prebuilt|--resume|--ps|--logs) ;; *) fail "$usage" ;; esac
  case "$mode:$offline" in
    *:|--prebuilt:--offline|--resume:--offline) ;;
    *) fail "$usage" ;;
  esac
  [ "$#" -le 2 ] || fail "$usage"
  if [ "$mode" = "--prebuilt" ]; then
    [ -f compose.release.yml ] && [ -f compose.pinned.yml ] && [ -f .env.release.example ] ||
      fail 'Open the unpacked Luma release directory before running --prebuilt.'
    [ ! -e .env.release ] && [ ! -L .env.release ] ||
      fail "Use bash $installer --resume to reuse the existing configuration."
  elif [ -n "$mode" ]; then
    [ -f .env.release ] && { [ -f compose.luma.yml ] || [ -f compose.pinned.yml ]; } ||
      fail 'Open the original luma-skill/skill-hub directory with its .env.release.'
    [ -z "$offline" ] || [ -f compose.pinned.yml ] || fail 'Offline mode requires a fixed-version release kit.'
    install_id=$(sed -n '1s/^COMPOSE_PROJECT_NAME=//p' .env.release)
    printf '%s\n' "$install_id" | grep -Eq '^luma-local-[a-f0-9]{12}$' ||
      fail 'This .env.release was not created by the local installer.'
    configured=true
  fi

  command -v docker >/dev/null || fail 'Install Docker Engine and the Docker Compose v2 plugin first.'
  command -v python3 >/dev/null || fail 'Install Python 3 to check the resolved loopback bindings.'
  local_docker compose version >/dev/null ||
    fail 'Install the Docker Compose v2 plugin and check that docker compose version works.'
  if [ -n "${DOCKER_HOST:-}" ] && [ -z "${DOCKER_CONTEXT:-}" ]; then
    endpoint=$DOCKER_HOST
  else
    endpoint=$(local_docker context inspect --format '{{.Endpoints.docker.Host}}') || stop "$?"
  fi
  case "$endpoint" in unix:///*) ;; *) fail 'Select a local Docker context with a Unix socket.' ;; esac
  local_docker info >/dev/null ||
    fail 'Start the local Docker engine and check that docker info works in this context.'

  if [ -z "$mode" ]; then
    command -v git >/dev/null && command -v openssl >/dev/null ||
      fail 'Install Git and OpenSSL before a fresh install.'
    if [ -e luma-skill ] || [ -L luma-skill ]; then
      fail "A luma-skill path already exists. For this installer’s checkout, enter luma-skill/skill-hub and run bash $installer --resume."
    fi
    stage=clone
    git clone --depth 1 https://github.com/Songhonglei/luma-skill.git || stop "$?"
    cd luma-skill/skill-hub
  fi

  if [ -z "$mode" ] || [ "$mode" = "--prebuilt" ]; then
    command -v openssl >/dev/null || fail 'Install OpenSSL to generate local credentials.'
    install_id="luma-local-$(openssl rand -hex 6)"
    stage=configuration
    db_password=$(openssl rand -hex 24)
    admin_password="Luma1-$(openssl rand -hex 18)"
    cookie_secret=$(openssl rand -hex 32)
    (
      set -C
      {
        printf 'COMPOSE_PROJECT_NAME=%s\n' "$install_id"
        while IFS= read -r line || [ -n "$line" ]; do
          case "$line" in
            SKILLHUB_VERSION=*)
              if [ -f compose.pinned.yml ]; then printf '%s\n' "$line"
              else printf 'SKILLHUB_VERSION=%s\n' "$install_id"
              fi ;;
            SKILLHUB_PUBLIC_BASE_URL=*) printf '%s\n' 'SKILLHUB_PUBLIC_BASE_URL=http://127.0.0.1:18080' ;;
            WEB_PORT=*) printf '%s\n' 'WEB_PORT=127.0.0.1:18080' ;;
            API_PORT=*) printf '%s\n' 'API_PORT=127.0.0.1:18081' ;;
            POSTGRES_PORT=*) printf '%s\n' 'POSTGRES_PORT=15432' ;;
            REDIS_PORT=*) printf '%s\n' 'REDIS_PORT=16379' ;;
            POSTGRES_PASSWORD=*) printf 'POSTGRES_PASSWORD=%s\n' "$db_password" ;;
            BOOTSTRAP_ADMIN_PASSWORD=*) printf 'BOOTSTRAP_ADMIN_PASSWORD=%s\n' "$admin_password" ;;
            SKILLHUB_DOWNLOAD_ANON_COOKIE_SECRET=*) printf 'SKILLHUB_DOWNLOAD_ANON_COOKIE_SECRET=%s\n' "$cookie_secret" ;;
            SKILLHUB_STORAGE_S3_ACCESS_KEY=*|SKILLHUB_STORAGE_S3_SECRET_KEY=*) printf '%s=\n' "${line%%=*}" ;;
            *) printf '%s\n' "$line" ;;
          esac
        done < .env.release.example
      } > .env.release
    )
    configured=true
  fi

  compose_overlay=compose.luma.yml
  if [ -f compose.pinned.yml ]; then
    compose_overlay=compose.pinned.yml
  fi

  luma_compose() {
    local_docker compose -p "$install_id" --env-file .env.release -f compose.release.yml -f "$compose_overlay" "$@"
  }

  case "$mode" in
    --ps) stage=status; luma_compose ps -a; exit ;;
    --logs) stage=logs; luma_compose logs --no-color --tail=50; exit ;;
  esac

  stage=configuration
  site_url=$(luma_compose config --format json | python3 -c '
import json
import sys

try:
    services = json.load(sys.stdin)["services"]
    ports = {}
    for name, service in services.items():
        bindings = service.get("ports", [])
        for binding in bindings:
            if binding.get("host_ip") != "127.0.0.1":
                raise ValueError(f"{name} must bind only to 127.0.0.1")
        if name in ("web", "server", "postgres", "redis"):
            if len(bindings) != 1 or not 1 <= int(bindings[0]["published"]) <= 65535:
                raise ValueError(f"{name} must publish one fixed loopback port")
            ports[name] = int(bindings[0]["published"])
    if len(set(ports.values())) != 4:
        raise ValueError("Web, API, PostgreSQL and Redis need distinct host ports")
    site = "http://127.0.0.1:" + str(ports["web"])
    if services["web"]["environment"]["SKILLHUB_PUBLIC_BASE_URL"] != site:
        raise ValueError("Set SKILLHUB_PUBLIC_BASE_URL to match the Web loopback port")
except (KeyError, TypeError, ValueError) as error:
    print(f"Invalid local Compose configuration: {error}", file=sys.stderr)
    sys.exit(1)
print(site)
') || stop "$?"
  if [ "$compose_overlay" = compose.pinned.yml ]; then
    if [ "$offline" = --offline ]; then
      stage=check-images
      images=$(luma_compose config --images) || stop "$?"
      missing=false
      while IFS= read -r image; do
        [ -n "$image" ] || continue
        if ! local_docker image inspect "$image" </dev/null >/dev/null 2>&1; then
          printf 'Missing local image: %s\n' "$image" >&2
          missing=true
        fi
      done <<EOF
$images
EOF
      [ "$missing" = false ] || fail 'Import the missing images into this Docker Engine and retry.'
      set -- --pull never
    else
      stage=pull
      luma_compose pull --policy missing server web || stop "$?"
      set --
    fi
    stage=start
    luma_compose up -d --no-build "$@" --wait --wait-timeout 300 || stop "$?"
  else
    stage=build
    luma_compose build server web || stop "$?"
    stage=start
    luma_compose up -d --wait --wait-timeout 300 || stop "$?"
  fi
  stage=verify-web
  expected_web_binding=${site_url#http://}
  web_binding_matches() {
    actual_web_binding=$(luma_compose port web 80 2>/dev/null) &&
      [ "$actual_web_binding" = "$expected_web_binding" ]
  }

  if ! web_binding_matches; then
    if [ "$mode" = "--resume" ]; then
      stage=recover-web
      printf 'Web port %s is missing or differs from the expected binding. Recreating Web once.\n' "$expected_web_binding" >&2
      luma_compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 web ||
        fail "Could not restore the Web binding at $expected_web_binding."
      stage=verify-web
    fi
    web_binding_matches || fail "Web is not published at $expected_web_binding."
  fi

  python3 -c '
import http.client
import sys

# Talk directly to the published port without following redirects or using proxy settings.
connection = http.client.HTTPConnection(sys.argv[1], timeout=10)
try:
    connection.request("GET", "/api/v1/auth/providers")
    status = connection.getresponse().status
    if status != 200:
        sys.exit(f"Web API returned HTTP {status} at {sys.argv[1]}.")
except (OSError, http.client.HTTPException) as error:
    sys.exit(f"Web API probe failed at {sys.argv[1]} ({type(error).__name__}).")
finally:
    connection.close()
' "$expected_web_binding" || stop "$?"
  printf '\nLuma Skill Hub: %s\n' "$site_url"
  printf '%s\n' 'First login: see BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD in .env.release.'
)
