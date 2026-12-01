# Deploy with Docker Compose

Run these steps in `luma-skill/skill-hub` with Docker Engine and Compose v2. Build the application images from the current checkout. The scanner, PostgreSQL, and Redis use the configured images. See the [project README](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/README.md) for local settings and the backup procedure.

## Configure and start

1. For a fresh installation, create `.env.release` from `.env.release.example` and restrict it to mode `600`. Replace the example database and administrator passwords. Record the deployment directory, Compose project name, and source revision.
2. Set `SKILLHUB_PUBLIC_BASE_URL` to the address people will use. Bind local services to `127.0.0.1` and set `SESSION_COOKIE_SECURE=true` behind the HTTPS reverse proxy in production. Configure DNS, TLS, and the proxy separately.
3. Reuse the same environment file and Compose project for each command.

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

Check Flyway compatibility before rolling back an application image. Run the [isolated restore exercise](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery.md) against an empty database and new storage. For S3, back up and restore objects from the same window.

The upstream `runtime.sh` and bare `compose.release.yml` use upstream images by default. Build with both Compose files for the Luma application.
