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

  isolated_env() {
    env -i PATH="$PATH" HOME="${HOME:-}" XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-}" \
      XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-}" SSH_AUTH_SOCK="${SSH_AUTH_SOCK:-}" \
      DOCKER_CONFIG="${DOCKER_CONFIG:-}" DOCKER_CONTEXT="${DOCKER_CONTEXT:-}" \
      DOCKER_HOST="${DOCKER_HOST:-}" \
      HTTP_PROXY="${HTTP_PROXY:-}" HTTPS_PROXY="${HTTPS_PROXY:-}" NO_PROXY="${NO_PROXY:-}" \
      http_proxy="${http_proxy:-}" https_proxy="${https_proxy:-}" no_proxy="${no_proxy:-}" \
      SSL_CERT_FILE="${SSL_CERT_FILE:-}" SSL_CERT_DIR="${SSL_CERT_DIR:-}" "$@"
  }

  local_docker() { isolated_env docker "$@"; }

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

  offline_overlay=
  if [ "$compose_overlay" = compose.pinned.yml ] &&
    { [ -f compose.offline.yml ] || [ -f offline-images.json ]; }; then
    [ -f compose.offline.yml ] && [ -f offline-images.json ] ||
      fail 'Extract the complete offline archive again. Its image manifest or Compose override is missing.'
    offline_overlay=compose.offline.yml
    offline=--offline
  fi

  compose_command() {
    command_runner=$1
    shift
    if [ -n "$offline_overlay" ]; then
      set -- -f "$offline_overlay" "$@"
    fi
    "$command_runner" docker compose -p "$install_id" --env-file .env.release \
      -f compose.release.yml -f "$compose_overlay" "$@"
  }
  luma_compose() { compose_command isolated_env "$@"; }

  case "$mode" in
    --ps) stage=status; luma_compose ps -a; exit ;;
    --logs) stage=logs; luma_compose logs --no-color --tail=50; exit ;;
  esac

  stage=configuration
  resolved=$(luma_compose config --format json | python3 -c '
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
    images = {}
    for name, service in services.items():
        image = service.get("image")
        if image and not service.get("profiles"):
            images.setdefault(image, []).append(name)
except (KeyError, TypeError, ValueError) as error:
    print(f"Invalid local Compose configuration: {error}", file=sys.stderr)
    sys.exit(1)
print(site)
print(" ".join(f"{name}:{port}" for name, port in ports.items()))
for image, names in images.items():
    print(image, names[0], ",".join(names))
') || stop "$?"
  site_url=$(printf '%s\n' "$resolved" | sed -n '1p')
  port_specs=$(printf '%s\n' "$resolved" | sed -n '2p')
  images=$(printf '%s\n' "$resolved" | sed -n '3,$p')

  if [ "$mode" != --resume ]; then
    stage=check-ports
    python3 -c '
import socket
import sys

busy = False
for item in sys.argv[1].split():
    service, port = item.split(":")
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", int(port)))
        except OSError as error:
            print(f"{service}: cannot bind 127.0.0.1:{port} ({error.strerror}).", file=sys.stderr)
            busy = True
if busy:
    sys.exit("Release the ports or set unused loopback ports in .env.release. If Web changes, update SKILLHUB_PUBLIC_BASE_URL too.")
' "$port_specs" || stop "$?"
  fi

  if [ "$compose_overlay" = compose.pinned.yml ]; then
    stage=check-images
    if [ -n "$offline_overlay" ]; then
      engine_platform=$(local_docker info --format '{{.OSType}}/{{.Architecture}}') || stop "$?"
      identity=$(python3 -c '
import json
import sys

with open("offline-images.json", encoding="utf-8") as stream:
    bundle = json.load(stream)
os, arch = sys.argv[1].split("/", 1)
platform = os + "/" + {"x86_64": "amd64", "aarch64": "arm64"}.get(arch, arch)
expected = bundle["platform"]
if platform != expected:
    sys.exit(f"This bundle targets {expected}, but Docker uses {platform}. Download the matching archive.")
for item in bundle["images"].values():
    print(item["localTag"], item["configDigest"], item["reference"].split("@")[1])
' "$engine_platform") || stop "$?"
    fi
    if [ "$offline" = --offline ]; then
      missing=false
      while read -r image _service services; do
        [ -n "$image" ] || continue
        if [ -n "$offline_overlay" ]; then
          image_id=$(local_docker image inspect --format '{{.Id}}' "$image" </dev/null 2>/dev/null) || image_id=
          if [ -n "$image_id" ] && printf '%s\n' "$identity" | awk -v image="$image" -v id="$image_id" \
            '$1 == image && ($2 == id || $3 == id) { found = 1 } END { exit !found }'; then
            continue
          fi
        elif local_docker image inspect "$image" </dev/null >/dev/null 2>&1; then
          continue
        fi
        printf 'Missing local image: %s (services: %s)\n' "$image" "$services" >&2
        missing=true
      done <<EOF
$images
EOF
      if [ "$missing" = true ]; then
        if [ -n "$offline_overlay" ]; then
          fail 'Import the verified archive into this Docker Engine with bash load-offline-images.sh docker.'
        fi
        fail 'Import the missing images into this Docker Engine and retry.'
      fi
    else
      stage=pull
      pull_timeout=${LUMA_PULL_IDLE_TIMEOUT:-300}
      printf '%s\n' "$pull_timeout" | grep -Eq '^[1-9][0-9]{0,4}$' ||
        fail 'LUMA_PULL_IDLE_TIMEOUT must be a positive number of seconds (1–99999).'
      watch_pull() {
        isolated_env python3 -c '
import os
import selectors
import signal
import subprocess
import sys
import time

timeout = int(sys.argv[1])
process = subprocess.Popen(sys.argv[2:], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, start_new_session=True)
seen = set()
remainder = b""
deadline = time.monotonic() + timeout

def interrupted(signum, frame):
    sys.exit(128 + signum)

signal.signal(signal.SIGTERM, interrupted)
signal.signal(signal.SIGINT, interrupted)
with selectors.DefaultSelector() as selector:
    selector.register(process.stdout, selectors.EVENT_READ)
    try:
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not selector.select(remaining):
                print(f"No new image pull progress for {timeout} seconds.", file=sys.stderr)
                sys.exit(124)
            chunk = os.read(process.stdout.fileno(), 8192)
            if not chunk:
                code = process.wait(timeout=max(0.1, deadline - time.monotonic()))
                sys.exit(code if code >= 0 else 128 - code)
            sys.stderr.buffer.write(chunk)
            sys.stderr.flush()
            *lines, remainder = (remainder + chunk.replace(b"\r", b"\n")).split(b"\n")
            for line in lines:
                line = line.strip()
                if line and line not in seen:
                    seen.add(line)
                    deadline = time.monotonic() + timeout
    except subprocess.TimeoutExpired:
        print(f"Image pull did not finish after {timeout} seconds without progress.", file=sys.stderr)
        sys.exit(124)
    finally:
        if process.poll() is None:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
' "$pull_timeout" "$@"
      }
      while read -r image service services; do
        [ -n "$image" ] || continue
        printf 'Preparing image %s (services: %s)\n' "$image" "$services" >&2
        compose_command watch_pull --progress plain --ansi never pull --policy missing "$service" || {
          code=$?
          printf 'Image pull failed: %s (services: %s). Check registry access or import it into this engine.\n' "$image" "$services" >&2
          stop "$code"
        }
      done <<EOF
$images
EOF
    fi
    stage=start
    luma_compose up -d --no-build --pull never --wait --wait-timeout 300 || stop "$?"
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
