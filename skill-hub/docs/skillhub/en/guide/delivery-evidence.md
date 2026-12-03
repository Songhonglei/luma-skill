# Delivery and verification

## Public artifacts

| Item | Evidence |
| --- | --- |
| GitHub Actions | Web, server, Python client and Compose checks, with end-to-end tests for local installation, data recovery and review workflows. [CI runs](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain) |
| Pinned release | Luma `v1.5.2` includes an installer, a CLI archive from the same build and `SHA256SUMS`. The release notes list the source commit, build run and two GHCR image digests. [Release artifacts](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.2) |
| PyPI | Python client `0.1.2` ships a wheel and source distribution for Python 3.10 or later. Both public downloads matched the SHA-256 hashes of the tested artifacts. [Files and hashes](https://pypi.org/project/luma-skill-hub-client/0.1.2/#files) · [Release changes](https://github.com/Songhonglei/luma-skill/pull/76) |
| Source license | The application source is licensed under Apache-2.0. Component licenses and upstream attribution ship with the source. [License](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/LICENSE) · [Source and licenses](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/UPSTREAM.md) |

## Independent tests

In December 2026, independent tests used the public `v1.5.2` artifacts or pinned images in isolated environments.

| Path | Verified result |
| --- | --- |
| Pinned installation | On Linux arm64, the first resume after releasing a conflicting port restored the Web endpoint and sign-in. The original configuration also survived a one-time pull failure. The first uncached install hit a Docker Hub network failure and recovered once the dependency images were reachable. The Linux amd64 release artifacts and image manifests passed verification. The installation is pending because the test environment lacked Docker Engine. |
| Luma CLI `0.3.3` | A new process used the saved registry to search and install a historical version. All paths and file bytes, including hidden files, matched the exact-version ZIP. |
| ClawHub CLI `0.23.3` | Search, inspection and installation worked for the current release. Use the Luma CLI for historical versions. |
| DeepSeek Harness Web `0.2.1-rc.3` | The plugin `0.6.4` built from Luma source started disconnected in a clean profile. It read back the registry address after a full restart, and the installed files matched the registry ZIP. |

The Python client was tested separately against two isolated registries. The tests covered submissions from the same client, publication after review, instance-specific tokens and historical ZIP downloads. See the [client acceptance guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/client-acceptance.md) for the steps and version boundaries.

## Identity integrations {#identity-integrations}

Deployments can configure OpenID Connect (OIDC) enterprise SSO and GitHub OAuth sign-in. OIDC sign-in passed in an isolated environment. For production, verify the actual identity provider and role mapping. The available sign-in methods depend on the deployment configuration. [Identity configuration](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/09-deployment.md#8-oidc-登录配置) · [Enterprise pilot guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery.md)
