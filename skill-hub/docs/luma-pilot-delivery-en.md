# Luma Skill Hub local pilot acceptance

[简体中文](luma-pilot-delivery.md) · **English**

Run the commands from the `skill-hub` directory. You need Docker Compose v2, Python 3, Node.js, pnpm, and Playwright Chromium. Use new Compose project names and ports for each run. The example uses isolated test accounts and volumes.

## First installation and business workflows

```sh
pilot_dir=$(mktemp -d)
pilot_commit=$(git rev-parse HEAD)
export LUMA_SKILL_HUB_SERVER_IMAGE="luma-pilot-server:$pilot_commit"
export LUMA_SKILL_HUB_WEB_IMAGE="luma-pilot-web:$pilot_commit"
export SKILLHUB_SERVICE_VERSION="$pilot_commit"
python3 scripts/pilot-env.py "$pilot_dir/source.env"
python3 scripts/pilot-env.py "$pilot_dir/restore.env" --port 38180 --restore
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" build server web
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" up -d --no-build --wait

pnpm -C web install --frozen-lockfile
pnpm -C web exec playwright install chromium
export PLAYWRIGHT_PILOT_ENV_FILE="$pilot_dir/source.env"
export PLAYWRIGHT_PILOT_INVENTORY="$pilot_dir/inventory.json"
PLAYWRIGHT_BASE_URL=http://127.0.0.1:38080 \
  pnpm -C web exec playwright test -c playwright.pilot.config.ts --grep "publishes, scans"
```

Server and Web images are tagged with the Git commit. The test configuration pins Scanner to `v0.2.28`. The test registers eight isolated accounts through the same proxy, with a separate registration rate limit for the pilot Compose deployment. It submits two skill versions, waits for actual scanner results, approves the submissions, and verifies historical ZIP content and member permissions. The detail page shows five initial reviews and loads a sixth when requested. Global publication and withdrawal both require review. The team version remains downloadable after withdrawal. Keep the test inventory in a private directory because it contains temporary test accounts.

## Backup, restore, and upgrade

Wait for active publications and reviews to finish. Stop services that write data, then keep the PostgreSQL dump and skill files in the same snapshot. This local pilot uses a file volume. With an external database or object storage, follow that environment's maintenance window and backup procedures.

```sh
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" stop web server
scripts/pilot-snapshot.sh backup luma-pilot-source "$pilot_dir/source.env" "$pilot_dir/snapshot"
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" up -d --no-build --wait

scripts/pilot-compose.sh luma-pilot-restore "$pilot_dir/restore.env" up -d --no-build --wait postgres
scripts/pilot-snapshot.sh restore luma-pilot-restore "$pilot_dir/restore.env" "$pilot_dir/snapshot"
scripts/pilot-compose.sh luma-pilot-restore "$pilot_dir/restore.env" up -d --no-build --wait

PLAYWRIGHT_BASE_URL=http://127.0.0.1:38180 PLAYWRIGHT_PILOT_VERIFY_ONLY=1 \
  pnpm -C web exec playwright test -c playwright.pilot.config.ts --grep "reads back restored"
```

`pilot-env.py --restore` disables first-sign-in admin initialization for the recovery project. If you prepare recovery settings manually from an existing `.env.release`, set `BOOTSTRAP_ADMIN_ENABLED=false` before starting Server. The database already contains the original accounts, roles, and password records. Sign in with an existing account after recovery. If the deployment requires initialization to stay enabled, `BOOTSTRAP_ADMIN_USER_ID` and `BOOTSTRAP_ADMIN_USERNAME` must identify the same local account as in the source database. New container settings do not replace credentials stored in the database.

The restore script verifies the snapshot and requires a separate project, an empty database, and an empty file volume. Verify the ZIP checksums for both versions, review and audit records, six reviews, and denial for a nonmember. Keep configuration files separately and sign in again after recovery.

## Restore across database versions

CI starts an application image from before V127 on an empty V125 database and creates data through publishing and review. It restores a snapshot into a separate project and introduces a V126 table conflict. It checks that the migration rolls back and leaves no V126 record. The recovery project reads back business data on V125 and V126, then upgrades to the current image. It verifies the V127 operations mode and V128 member invitation migrations and checks the data again. The source instance keeps its prior operating rules.

```sh
# Use the preceding procedure to create a V125 snapshot. Use a new project for the fault test.
python3 scripts/pilot-env.py "$pilot_dir/migration-fault.env" --port 38280 --restore
scripts/pilot-migration.sh luma-pilot-migration-fault "$pilot_dir/migration-fault.env" "$pilot_dir/snapshot"
```

Restore the snapshot to a third project using the preceding recovery procedure. Use an application image from before V127 to start and verify the data at V125, then at V126. Switch to the current image, migrate, and verify the data again. For a release, also check the actual old image and configuration, database migrations, storage, and rollback window.

## Publication failure regressions

The GitHub Actions **Skill Hub Pilot E2E** job covers first installation, business workflows, and an isolated restore for relevant commits. Failure cases cover replacing a ZIP missing `SKILL.md`, updating and resubmitting after a rejection, and retrying the same version after an interruption of the scanner. The short scanner timeout is specific to the isolated failure test.

## Enterprise SSO acceptance

Use a dedicated OIDC client. Set the server configuration from the [deployment reference (Chinese)](09-deployment.md#8-oidc-登录配置) and register the instance callback `/login/oauth2/code/{registrationId}` with the identity provider. Use a different registration ID for each provider.

| Scenario | Evidence to retain |
| --- | --- |
| Valid OIDC callback | Record the sign-in entry, callback, and authenticated session. Sign in again using the same provider and `sub` and verify mapping to the same account. |
| Invalid callback | Use a test identity source to check that invalid state, nonce, issuer, audience, expired tokens, and replayed callbacks are rejected. Check for unintended account or session changes. |
| Domain and access revocation | Use allowed and denied test identities to check the environment's access rules. Disable a test account and verify its existing session and next sign-in. |

Use temporary signing keys, synthetic email addresses, and test accounts with the isolated identity source. Verify actual enterprise SSO, SMTP, and target clients separately in the authorized pilot environment.
