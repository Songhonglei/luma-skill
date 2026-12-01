(
  set +x
  set -eu
  umask 077
  docker compose version >/dev/null
  docker info >/dev/null
  install_id="luma-local-$(openssl rand -hex 6)"
  db_password=$(openssl rand -hex 24)
  admin_password="Luma1-$(openssl rand -hex 18)"
  cookie_secret=$(openssl rand -hex 32)

  if [ -e luma-skill ] || [ -L luma-skill ]; then
    printf '%s\n' 'A luma-skill path already exists. Run the installer from another directory, or see the deployment guide.' >&2
    exit 1
  fi
  git clone --depth 1 https://github.com/Songhonglei/luma-skill.git
  cd luma-skill/skill-hub
  set -C
  {
    printf 'COMPOSE_PROJECT_NAME=%s\n' "$install_id"
    while IFS= read -r line || [ -n "$line" ]; do
      case "$line" in
        SKILLHUB_VERSION=*) printf 'SKILLHUB_VERSION=%s\n' "$install_id" ;;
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

  luma_compose() {
    docker compose -p "$install_id" --env-file .env.release -f compose.release.yml -f compose.luma.yml "$@"
  }
  luma_compose config --quiet
  luma_compose build server web
  luma_compose up -d --wait --wait-timeout 300
  printf '\nLuma Skill Hub: http://127.0.0.1:18080\n'
  printf '%s\n' 'First login: admin. See BOOTSTRAP_ADMIN_PASSWORD in luma-skill/skill-hub/.env.release.'
)
