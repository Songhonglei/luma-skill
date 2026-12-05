# Deploy with Docker Compose

[简体中文](../../guide/deployment.md) · **English**

## Try it locally

For release bundles and preloaded images, see the [fixed-version installation guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/fixed-release-en.md#restricted-network-installation).

Use Git, OpenSSL, Python 3, and Docker Engine with Compose v2 on a local Unix socket. In a new directory, start Bash or Zsh and run the [Docker script from the landing page](../index.md#local-install). It builds Server and Web from the current `main` source and writes a private `.env.release` file with mode `600`. The scanner, PostgreSQL, and Redis use the configured images.

Before startup the script checks that all four ports bind to `127.0.0.1`. Open the URL printed on success, usually `http://127.0.0.1:18080`. The generated administrator credentials are in `.env.release`.

### Resume after a failed install

After configuration is created, keep the directory and volumes. Return to the original `luma-skill/skill-hub` with the same Docker context. Use the relevant command to inspect the failure.

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --ps
bash docs/skillhub/.vitepress/theme/install-local.sh --logs
```

For a port conflict, resolve the conflict or choose an available port in `.env.release`. When changing `WEB_PORT`, update `SKILLHUB_PUBLIC_BASE_URL` as well. For example, `WEB_PORT=127.0.0.1:28080` uses `http://127.0.0.1:28080`. You can also change the local API, PostgreSQL, and Redis ports. Keep the original project name, image tag, and credentials. For EOF, 502, or DNS errors, check the failed step. Image pulls use the Docker engine’s network. Maven and npm downloads inside the build depend on build-container DNS and proxy settings. Resume from the original directory once access is restored.

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --resume
```

Resume checks the settings again and uses the same Compose project, volumes, and available build cache. If setup stopped before creating the configuration, address the prerequisite error and start again in a new empty directory. Keep the original directory for diagnosis and redact credentials from shared logs.

## Production or custom deployment

1. In `luma-skill/skill-hub`, create `.env.release` from `.env.release.example` with mode `600` for a new deployment. Set `COMPOSE_PROJECT_NAME`, replace the example database and administrator passwords, and generate `SKILLHUB_DOWNLOAD_ANON_COOKIE_SECRET` with `openssl rand -hex 32`. For local storage, clear `SKILLHUB_STORAGE_S3_ACCESS_KEY` and `SKILLHUB_STORAGE_S3_SECRET_KEY`. For S3, set the deployment credentials.
2. Set `SKILLHUB_PUBLIC_BASE_URL` to the actual site URL. Use loopback bindings for local use and `SESSION_COOKIE_SECURE=true` behind an HTTPS reverse proxy. Record the directory, Compose project name, and source revision.
3. Use a dedicated shell for these commands and check for environment variables that would take precedence over the file.

```sh
make validate-release-config
docker compose --env-file .env.release -f compose.release.yml -f compose.luma.yml build server web
docker compose --env-file .env.release -f compose.release.yml -f compose.luma.yml up -d --wait
```

Sign in as the administrator and open **Administration → System Configuration** to set the operating mode, sign-in policy, and notifications. Verify search, an actual scan, publication and approval, and a fixed-version download. Suite Bundle confirmation is a separate opt-in. See [Bundle import](./suite-bundle.html).

## Operate an instance

- **Branding**. A super administrator sets the name, logo, and links in Site and Homepage settings. Upload a PNG or JPEG smaller than 1 MB. The favicon is generated from the same logo. Back up logos with package storage.
- **Email**. Configure SMTP in `.env.release`. Manage notification enablement, digests, and site URL in **Notifications and Maintenance → Email configuration**. Users verify their address under Notification Settings. Test actual receipt of a code and a business notification. [Mail operations guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/notification-email.md)
- **Device sign-in**. The CLI uses the `/device` page derived from `SKILLHUB_PUBLIC_BASE_URL`. See the [operations reference](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/09-deployment.md) for overrides, authorization rules, and container recreation. Align the Web base path, API base path, and public URL when deploying under a subpath.
- **Storage and telemetry**. Packages use a local volume by default. Configure [S3-compatible storage](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/object-storage.md), [browser analytics](./frontend-analytics.html), or [OTLP logs](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/business-event-logs.md) as needed.
- **Clusters**. See [Kubernetes](./kubernetes.html) and verify the application image and configuration sources before applying manifests.

## Upgrade and restore

Record the images and configuration. Back up the database and package files in the same write-free window. Keep the project name, environment file, volumes, and the order of both Compose files. Rebuild Server and Web, run `up -d --wait`, inspect migrations, then read back historical ZIP files, permissions, and review records. Recreate affected containers after environment changes.

Set `BOOTSTRAP_ADMIN_ENABLED=false` in the recovery configuration before starting the server on a restored database. Sign in with an existing account from the source instance. If bootstrap must remain enabled, use the matching user ID and username from the source database.

Check Flyway compatibility before rolling back an application image. Run the [isolated restore exercise](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery-en.md) against an empty database and new storage. For S3, back up and restore objects from the same window.

The upstream `runtime.sh` and bare `compose.release.yml` use upstream images by default. Build with both Compose files for the Luma application.
