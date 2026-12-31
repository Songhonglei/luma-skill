# Luma Skill Hub

[简体中文](README.md) · **English**

[![Skill Hub CI](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml/badge.svg?branch=main&event=push)](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain)
[![Skill Hub Pages](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-pages.yml/badge.svg?branch=main&event=workflow_dispatch)](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-pages.yml?query=branch%3Amain)
[![Python client on PyPI](https://img.shields.io/pypi/v/luma-skill-hub-client.svg?label=PyPI)](https://pypi.org/project/luma-skill-hub-client/)

Luma Skill Hub is a self-hosted registry for agent skills. Teams can publish, review, and distribute skills and suites. Use separate spaces to manage access or a single global space to simplify operations.

[Deployment and operations](docs/skillhub/en/guide/deployment.md) · [User guide](docs/skillhub/en/guide/index.md) · [Third-party dependencies](docs/dependencies-en.md) · [Project website](https://songhonglei.github.io/luma-skill/skill-hub/en/)

[Fixed releases](https://github.com/Songhonglei/luma-skill/releases) · [Independent verification](docs/skillhub/en/guide/delivery-evidence.md) · [Apache-2.0 application license](LICENSE)

**[v1.7.0](https://github.com/Songhonglei/luma-skill/releases/tag/v1.7.0)** adds [online drafts](docs/skillhub/en/guide/skill-publish.md), [optional semantic search](docs/skillhub/en/guide/skill-discovery.md), [version feedback and statistics](docs/skillhub/en/guide/social.md), and [team onboarding and handovers](docs/skillhub/en/guide/operating-modes.md). See the [upgrade notes](docs/10-delivery-roadmap-en.md) before migrating.

![Luma Skill Hub home page with search, top downloads, and recent releases](docs/skillhub/public/screenshots/en/luma-home.png)

Browse and search from the home page. Open a skill to see its versions, files, and install commands. Screenshots use sample data from local acceptance testing.

<details>
<summary>More screenshots</summary>

**Operating modes** · Super administrators can compare Agile, Standard, and Advanced modes and preview the impact of switching.

![Three operating modes in the administration settings](docs/skillhub/public/screenshots/en/luma-operating-modes.png)

**Publishing on mobile** · Upload a package, set its visibility, and submit it.

<img src="docs/skillhub/public/screenshots/en/luma-publish-mobile.png" width="300" alt="Uploading and publishing a skill package on mobile">

</details>

## Delivery and compatibility

| Check | Evidence |
| --- | --- |
| Automated checks | GitHub Actions checks the Web UI, Server, Compose, Python client, local installer, and end-to-end workflows. [CI runs](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain) |
| Fixed releases | The release workflow produces a lightweight installer, architecture-specific offline bundles, the matching CLI, and `SHA256SUMS`. [Releases](https://github.com/Songhonglei/luma-skill/releases) |
| Installation and recovery | Compose can install offline after images are loaded. K3s tests started from preloaded images and restored PostgreSQL and skill files to new volumes. [Fixed-version installation](docs/fixed-release-en.md) · [Kubernetes operations](docs/skillhub/en/guide/kubernetes.md) |
| Clients and sign-in | The PyPI client supports Python 3.10 and later. Isolated tests verified OIDC sign-in, current-version installation with ClawHub, and installation with DSH after saving settings and restarting the host. [Integration and independent verification](docs/skillhub/en/guide/delivery-evidence.md) |

## Operations and review

- **Agile.** Everyone shares one space. Owners' public skills go live after security checks pass. Skill owners review contributions.
- **Standard.** Everyone shares one space. Platform administrators review public submissions.
- **Advanced.** Skills and members are managed by space. Team-space and global submissions have separate review scopes.

See [Operating modes](docs/skillhub/en/guide/operating-modes.md) for mode selection and downgrade impact. Submitters track requests in **Console → Requests and Reviews → My Requests**. Reviewers open the **Review Center** to review submissions or accept a skill transfer.

Super administrators can open **Administration → Alerts** to find overdue reviews, items without eligible reviewers, failed scans, and scan timeouts. Select a metric to see the affected items and who to contact. The page refreshes every five minutes while visible and can also be refreshed manually. [Review and exception alerts](docs/skillhub/en/guide/review.md)

## Install

Choose a fixed version from [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases/latest) and verify the installation bundle. The installer uses prebuilt images. For restricted networks, choose the `x86_64` or `arm64` offline bundle when available, load its images, and install. Resume an interrupted installation from the original directory. [Fixed-version installation](docs/fixed-release-en.md)

To try the project from source, install Git, OpenSSL, Python 3, Docker Engine, and Docker Compose v2. In an empty directory, run the [Docker installation script](https://songhonglei.github.io/luma-skill/skill-hub/en/#local-install) with Bash or Zsh. The default web address is `http://127.0.0.1:18080`. The installer saves the admin account and generated password in `.env.release` with permissions set to `600`.

If installation stops, check and resume from the original `luma-skill/skill-hub` directory using the [deployment guide](docs/skillhub/en/guide/deployment.md#resume-after-a-failed-install). For production deployments and upgrades, follow the [deployment guide](docs/skillhub/en/guide/deployment.md) and retain the data described in [Backup and restore](#backup-and-restore).

## Publish a skill

The publish form accepts ZIP archives, skill folders, and public external links from GitHub, ClawHub, Tencent SkillHub, and Skills.sh. For GitHub, use the target folder or `SKILL.md` URL when possible. The package description pre-fills the editable listing summary. The original text stays in the package. Published external versions also link to their original source.

GitHub repository archives have a 20 MiB download limit. Skill packages also have limits on expanded size and file count. If the archive is too large, download the target folder separately, keep `SKILL.md` at its root, and upload it locally.

## Backup and restore

For Kubernetes with bundled PostgreSQL and local file storage, use `deploy/k8s/snapshot.sh` for same-version backup and recovery to a separate namespace. [Kustomize backup and restore](docs/skillhub/en/guide/kubernetes.md#backup-and-restore)

For deployments with bundled PostgreSQL and local file storage, back up the database and skill files together. With S3, take a bucket snapshot or backup from the same maintenance window and retain object keys and prefixes.

1. Pause publishing, review, and other writes during a maintenance window. Wait for any active jobs to finish. Store a protected copy of `.env.release` and record the Server and Web image references.
2. Export PostgreSQL from the same instance using `pg_dump -Fc`. Archive the Server volume mounted at `/var/lib/skillhub/storage`, preserving file paths and permissions. Use `docker inspect` to verify mounts and volume names. Keep the database dump and file archive together.
3. Start the recovery instance with a separate Compose project name, ports, and fresh volumes. Start PostgreSQL first. Use `pg_restore --exit-on-error --no-owner --no-privileges` to load the dump into an empty database, then restore skill files to the target volume. Route mail to a test inbox and set `BOOTSTRAP_ADMIN_ENABLED=false` before starting Server and Web.
4. Sign in to the recovery instance with an existing source account. Verify versions, approvals, and audit records. Download a historical ZIP and compare its contents. Test access with an authorized account and an unauthorized account. The recovery instance rebuilds temporary caches and users sign in again.

## CLI

The Web UI provides copyable `skillhub` commands. [Build the CLI](cli/RELEASE.md) from this repository and point it to your registry.

```sh
make cli-install build-cli
npm install --global "$PWD/cli"
skillhub onboard --registry http://127.0.0.1:18080
skillhub search calendar
```

You can also run `skillhub onboard` and enter a remote instance URL when prompted. The DSH plugin also requires an instance URL. See [DeepSeek Harness integration](docs/dsh-integration-en.md).

For the matching CLI archive and checksum instructions, see [Fixed-version installation](docs/fixed-release-en.md).

## Python client

The [Python client](examples/python/README.md) can search skills, download exact versions, and submit packages. After installing it, use the [client acceptance guide](docs/client-acceptance-en.md) to configure and validate it against your Luma instance.

```sh
python3 -m pip install luma-skill-hub-client
```

## Develop and verify

```sh
cd web
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

- [Documentation map](docs/README.md) · [Delivery roadmap](docs/10-delivery-roadmap-en.md)
- [Local pilot and acceptance guide](docs/luma-pilot-delivery-en.md)
- [Deployment configuration](docs/09-deployment.md) (Chinese) · [Docker deployment guide](docs/skillhub/en/guide/deployment.md)
- [Source and licenses](UPSTREAM.md) · [Report a security issue](SECURITY.md) · [Contributing](CONTRIBUTING.md)

### Preview the website

From this directory, run `cd docs/skillhub && npm ci && npm run dev`. To publish, select GitHub Actions as the Pages source in the repository settings, then run [Skill Hub Pages](../.github/workflows/skill-hub-pages.yml) manually from `main`. The website and user guides are built together.
