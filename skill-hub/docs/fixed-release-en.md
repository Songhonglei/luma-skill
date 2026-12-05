# Fixed-version installation

[简体中文](fixed-release.md) · **English**

## Host checks

Run these commands on the host that will run the installer. Verify that your account can reach Docker Engine and that the Docker Compose v2 plugin is available.

```sh
docker info --format '{{.OSType}}/{{.Architecture}}'
docker compose version
```

The installer connects to Docker Engine over a local Unix socket and requires Python 3 and OpenSSL. If an Agent container has no access to a local Engine, run the installer on a configured host or VM. For an amd64 cold-install test, use a dedicated Linux x86_64 environment with no relevant images cached.

## Download and verify

Choose a version on [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases). Select one installation bundle.

| File | Use |
| --- | --- |
| `luma-skill-hub-<tag>.tar.gz` | Lightweight bundle with scripts and manifests. Pulls images during installation. |
| `luma-skill-hub-<tag>-offline-x86_64.tar.gz` | Complete offline bundle for Linux x86_64 (`linux/amd64`). |
| `luma-skill-hub-<tag>-offline-arm64.tar.gz` | Complete offline bundle for Linux ARM64 (`linux/arm64`). |
| `luma-skillhub-cli-<tag>.tgz` | Optional Node.js CLI from the same release. |

Download the selected bundle and `SHA256SUMS`. Before extracting, run `sha256sum --ignore-missing -c SHA256SUMS` on Linux or `shasum -a 256 --ignore-missing -c SHA256SUMS` on macOS. Verify that the output shows `OK` for the file you downloaded. For older releases, use the asset list on the release page.

## Install locally

Extract the bundle, change to the release directory, and run:

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt
```

The bundled `release.json` records the release version, source commit, and Server and Web image digests. On first install, the lightweight bundle checks four loopback ports before fetching missing images from GHCR (Server, Web, and Scanner) and Docker Hub (PostgreSQL and Redis). Image pulls stop after 300 seconds without progress and report the affected images and services. On a slow connection, you can temporarily set `LUMA_PULL_IDLE_TIMEOUT=600`. After freeing a port or restoring registry access, resume in the original directory with the original configuration. If you change the Web port, update `SKILLHUB_PUBLIC_BASE_URL` as well.

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --ps
bash docs/skillhub/.vitepress/theme/install-local.sh --logs
bash docs/skillhub/.vitepress/theme/install-local.sh --resume
```

The installer checks the actual host port mapping and reaches the Web API before printing the URL. If the Web port mapping is missing during a resume, the installer attempts to recreate the Web container once for the current project, reusing the images, configuration, and volumes. First-sign-in credentials are stored in `.env.release` in the release directory.

Newer bundles set `SKILLHUB_SERVICE_VERSION` to the release version. The operations-mode API reads this setting for its `release` field. For older bundles, verify the version against `release.json` and the actual image digests.

### Restricted-network installation

Choose the complete offline bundle for the server's architecture. It contains Server, Web, Scanner, PostgreSQL, and Redis images along with the manifests for that release. Install Docker Engine and Compose beforehand. Verify and extract the bundle, then run the following commands from its directory:

```sh
bash load-offline-images.sh docker
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt --offline
# Resume in the same directory after an interruption.
bash docs/skillhub/.vitepress/theme/install-local.sh --resume --offline
```

The loader checks Docker Engine's architecture, imports the images, and verifies their identity. Offline installation lists any missing images and the services that need them. Startup begins once every image is present. K3s can import the same bundle. See [Kubernetes on restricted networks](https://songhonglei.github.io/luma-skill/skill-hub/en/guide/kubernetes.html#restricted-networks).

#### Use an internal registry or a preloaded cache

Bundles that support `--offline` can start with locally available images. From the extracted release directory, list the required Server, Web, Scanner, PostgreSQL, and Redis images:

```sh
docker compose --env-file .env.release.example \
  -f compose.release.yml -f compose.pinned.yml config --images | sort -u
```

To use an internal registry, mirror the images there and verify the target platform and digests. Update Server, Web, and `storage-permissions` in `compose.pinned.yml` to use the internal references. Server and `storage-permissions` use the same digest. In the same override file, set full `image` references for `skill-scanner`, `postgres`, and `redis` as needed. After mirroring and pre-pulling, use `docker image inspect <full-reference-from-manifest>` to confirm that the same Docker Engine recognizes each reference.

On an isolated host, use `docker image load -i <verified-image-archive>` to load images. For `@sha256:` references, check the full reference after loading. If the image store restored only a tag, pull by digest from a trusted internal registry or use an image transfer method that preserves digest references.

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt --offline
# After a failure, load missing images, check status, and resume here.
bash docs/skillhub/.vitepress/theme/install-local.sh --resume --offline
```

Offline mode checks local images before starting and disables pulls at startup. For networked installation, use `--prebuilt`. If `.env.release` already exists, use it in place of `.env.release.example` in the image listing command and keep the original directory and Compose project.

## CLI

Replace `<tag>` in the filename with the chosen release tag.

```sh
npm install --global ./luma-skillhub-cli-<tag>.tgz
skillhub version
skillhub onboard --registry http://127.0.0.1:18080
```

When you install an exact version with `skillhub install @global/example-skill --version 1.0.0 --dir ./skills`, the skill directory contains only the files from the ZIP. The CLI tracks the version and file fingerprints in its local inventory. Verify with `skillhub list --dir ./skills --json`.

## Build and release

Start the **Skill Hub fixed release** workflow from a checked `main` branch and supply a new version. It builds Linux amd64 and arm64 images from the same source, verifies manifests anonymously, and selects and verifies each platform image digest before building two offline bundles. Before publication it verifies image identity in both bundles, runs an x86_64 offline startup check, and checks first sign-in and resume with the lightweight bundle. The release notes record the build run, source commit, image references, and download sizes.

When creating GHCR packages for the first time, if anonymous verification fails because of package visibility, make the Server and Web packages public in GitHub Packages and rerun the workflow. Reuse the version only after confirming that the release has not been created. Scanner uses the version pinned separately in the deployment dependencies.
