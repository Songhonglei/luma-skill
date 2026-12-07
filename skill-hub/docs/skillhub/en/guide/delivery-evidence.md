# Delivery and verification

[简体中文](../../guide/delivery-evidence.md) · **English**

## Public artifacts

| Item | Evidence |
| --- | --- |
| GitHub Actions | Web, server, Python client and Compose checks, with end-to-end tests for local installation, data recovery and review workflows. [CI runs](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain) |
| Pinned release | Starting with `v1.5.5`, pinned releases include a lightweight installer, two architecture-specific offline archives, a CLI archive from the same build and `SHA256SUMS`. The release notes list the source commit, build run and two GHCR image digests. [Latest release artifacts](https://github.com/Songhonglei/luma-skill/releases/latest) |
| PyPI | Python client `0.1.2` ships a wheel and source distribution for Python 3.10 or later. Both public downloads matched the SHA-256 hashes of the tested artifacts. [Files and hashes](https://pypi.org/project/luma-skill-hub-client/0.1.2/#files) · [Release changes](https://github.com/Songhonglei/luma-skill/pull/76) |
| Source license | The application source is licensed under Apache-2.0. Component licenses and upstream attribution ship with the source. [License](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/LICENSE) · [Source and licenses](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/UPSTREAM.md) |

## Independent tests

In December 2026, independent tests used public release artifacts or pinned images in isolated environments.

| Path | Verified result |
| --- | --- |
| Pinned installation | `v1.5.2` on Linux arm64 and `v1.5.3` on Linux amd64 passed installation, sign-in and readback of two skill versions. Resuming with the original configuration passed once the conflicting port was freed or the registry became reachable. |
| Luma CLI `0.3.3` | A new process used the saved registry to search and install a historical version. All paths and file bytes, including hidden files, matched the exact-version ZIP. |
| ClawHub CLI `0.23.3` | Search, inspection and installation worked for the current release. Use the Luma CLI for historical versions. |
| DeepSeek Harness Web `0.2.1-rc.3` | The plugin `0.6.4` built from Luma source started disconnected in a clean profile. It read back the registry address after a full restart, and the installed files matched the registry ZIP. |

The Python client was tested separately against two isolated registries. The tests covered submissions from the same client, publication after review, instance-specific tokens and historical ZIP downloads. See the [client acceptance guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/client-acceptance-en.md) for the steps and version boundaries.

## Pinned deployment verification

- **Public v1.5.5 artifacts.** All four archives were downloaded anonymously and verified against SHA-256. Each offline archive contains five images for its target architecture. The published ARM64 archive started offline with Docker Compose and with preloaded images on single-node K3s on native ARM64. Both Web API probes returned HTTP 200. [v1.5.5 Release](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.5) · [Release checks](https://github.com/Songhonglei/luma-skill/actions/runs/47288757847)
- **Pre-release recovery drills.** The candidates passed Docker Compose installation and resume on Linux x86_64 and native Linux ARM64. The single-node K3s drills paused writers for backup and restored to a new namespace and empty volumes. The database test record and file SHA-256 matched on both architectures. [Acceptance scope](https://github.com/Songhonglei/luma-skill/pull/82) · [Kubernetes deployment and recovery](./kubernetes.md)
- **v1.5.4 business readback.** After K3s recovery to new volumes, historical ZIPs, permissions and review records were checked, and a new version was published. Admin alert access and the five-minute refresh were also verified. [v1.5.4 Release](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.4)

## Identity integrations {#identity-integrations}

Deployments can configure OpenID Connect (OIDC) enterprise SSO and GitHub OAuth sign-in. OIDC sign-in passed in an isolated environment. For production, verify the actual identity provider and role mapping. The available sign-in methods depend on the deployment configuration. [Identity configuration (Chinese)](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/09-deployment.md#8-oidc-登录配置) · [Enterprise pilot guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery-en.md)
