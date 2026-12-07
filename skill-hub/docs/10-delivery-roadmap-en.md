# Luma Skill Hub delivery roadmap

[简体中文](10-delivery-roadmap.md) · **English**

## Current delivery

- **Fixed release.** [v1.5.5](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.5) includes a lightweight installer, complete offline bundles for `x86_64` and `arm64`, the matching CLI `0.3.4`, and checksums. All four archives were downloaded anonymously and verified with SHA-256. See [Fixed-version installation](fixed-release-en.md).
- **Offline install and restore.** Pre-release bundles were tested on Tencent Cloud Linux x86_64 and native ARM64 Linux. Tests covered offline Docker Compose installation and resume as well as single-node K3s backup with writes paused and restore to fresh volumes. The published v1.5.5 bundle also passed Docker Compose and K3s startup checks on native ARM64. See [Delivery and verification](skillhub/en/guide/delivery-evidence.md).
- **Operations and review.** Agile, Standard, and Advanced modes support impact previews before switching, skill contributions, member access requests, and transfers of skills and space ownership. Exception alerts show details and contacts, with a five-minute refresh while the page is visible. Primary workflows were tested in isolated environments. See [Operating modes](skillhub/en/guide/operating-modes.md).
- **Ownership and versions.** Publishing a skill globally preserves the skill and version IDs. Old coordinates and historical team versions retain their access rules. Operators can inventory legacy copies and consolidate copies that match the content and reference requirements. See [Global skill ownership (Chinese)](global-skill-ownership.md).
- **Install and connect.** The website provides a local Docker installer and an Agent setup prompt. Luma CLI saves the instance URL. DSH requires an instance URL. The Python client is available on [PyPI](https://pypi.org/project/luma-skill-hub-client/). See [Client setup and acceptance](client-acceptance-en.md).
- **Pilot evidence.** Isolated tests covered scanning, publication review, historical ZIP readback, migration failure rollback, and publication after recovery. Test OIDC and QQ SMTP email delivery passed. The enterprise identity provider, business email, target clients, and recovery time remain to be tested in the pilot environment. See [Pilot guide](luma-pilot-delivery-en.md).
- **Historical fixed-release testing.** An independent Linux arm64 environment verified anonymous v1.5.2 artifacts, login, and two published skill versions. Pull failures and port conflicts could be resumed from the original directory. CLI `0.3.3` installed the historical version with files matching the ZIP. The cold install initially hit a Docker Hub network failure and resumed successfully after access was restored. See [Fixed-version installation](fixed-release-en.md).
- **Historical amd64 testing.** v1.5.3 passed Compose deployment, resume after port conflicts and pull failures, readback of two versions, and file comparison for a historical version installed by CLI `0.3.4` in an isolated Tencent Cloud Linux amd64 environment. The first uncached pull hit a GHCR network failure and resumed successfully from the original directory when access returned. See [Fixed-version installation](fixed-release-en.md).
- **Client verification.** Luma CLI reused a saved instance in a new process and installed an exact version. DSH host Web `0.2.1-rc.3` and plugin `0.6.4` built from Luma source passed saved settings, restart, and versioned installation checks. ClawHub `0.23.3` passed the current-version flow. Use Luma CLI for historical versions. See [Client setup and acceptance](client-acceptance-en.md).
- **Python client.** [PyPI 0.1.2](https://pypi.org/project/luma-skill-hub-client/0.1.2/) fixes HTTP 403 after checking identity and submitting on the same client, keeps the instance URL fixed per client, preserves errors for exact versions, and replaces destination files after downloads complete. The tested artifacts passed submission, historical version, and credential isolation checks against two isolated instances. Public artifact checksums match the tested artifacts.

## Next phase

| Priority | Work | Completion criteria |
| --- | --- | --- |
| P1 | Enterprise pilot | Deploy and restore using the enterprise's actual registry, database, storage, and backups. Measure recovery time, verify permissions, historical ZIPs, and review records, then publish and download a new version. Verify enterprise SSO, business email, and installation in the target Agent. |

## Deferred

- Java package names, Maven coordinates, and Go module and import paths. Evaluate build, image, existing deployment compatibility, and rollback costs before starting the migration.
