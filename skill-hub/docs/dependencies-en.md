# Third-party dependencies and external services

[简体中文](dependencies.md) · **English**

Luma Skill Hub derives from iFlytek SkillHub v0.2.28. See [Source and licenses](../UPSTREAM.md) for the original revision and Apache-2.0 license. The LumaSkill marks have a separate [MIT license](../../assets/brand/LICENSE).

## Runtime and build

| Dependency | Purpose | Configuration or version source |
| --- | --- | --- |
| Java 21, Spring Boot, Maven | Server builds, APIs, security, data access, and scheduled jobs | [Server POM](../server/pom.xml) and module POMs. Flyway manages database migrations. |
| PostgreSQL, Redis | Business data, sessions, caches, and asynchronous jobs | [Compose environment template](../.env.release.example). Keep backups of PostgreSQL and skill files. |
| Node.js, pnpm, React, Vite, Nginx | Build and serve the Web UI and proxy API requests | [Web manifest](../web/package.json), [lockfile](../web/pnpm-lock.yaml), and [Dockerfile](../web/Dockerfile). |
| TanStack, Radix, i18next, Markdown and charting tools | Request state, navigation, interaction, translation, and document previews | Web manifest and lockfile include lazy-loaded modules and transitive dependencies. |
| Scanner, Cisco AI Skill Scanner | Scan uploaded skills and files | Compose, Helm, and Kustomize default to `ghcr.io/iflytek/skillhub-scanner:v0.2.28`. Compose pins the tag independently through `SKILLHUB_SCANNER_VERSION`. Source builds use the [Scanner Dockerfile](../scanner/Dockerfile). |
| Node.js, Bun, CLI libraries | Build the CLI, connect to a registry, and install skills locally | [CLI manifest](../cli/package.json) and [lockfile](../cli/bun.lock). The upstream npm package remains a compatibility distribution option. |
| Skopeo | Copy single-platform OCI images by digest when building fixed releases | Installed from the release runner's package repository for offline packaging. [Skopeo](https://github.com/containers/skopeo) |
| VitePress, Vue | Build the Chinese and English guides and landing pages | [Docs manifest](skillhub/package.json) and [lockfile](skillhub/package-lock.json). Used during documentation builds. |
| Python, Requests | Connect the example Python client to the registry | [Package metadata](../examples/python/pyproject.toml). Separate from the Server deployment. |
| Shields.io | Display the current PyPI release badge in the GitHub README | Used by the public README. See the [PyPI project page](https://pypi.org/project/luma-skill-hub-client/) for release details. |

Server, Web, and optional GitHub sync images are built from Luma source. Container base images, the pinned upstream Scanner, and package repositories support builds and deployments. Restricted networks can serve these through image mirrors and package proxies. Manifests and lockfiles list dependency versions.

## Optional outbound connections

| Scenario | When used | Destination or notes |
| --- | --- | --- |
| External import | A user submits a public skill link | GitHub, ClawHub, Tencent SkillHub, Skills.sh, and their download services. |
| GitHub sync | An operator configures and triggers collection | GitHub APIs and archives. The optional Go worker fetches and analyzes repositories. [Sync operations (Chinese)](github-sync-operations.md) |
| Built-in skills | A deployer explicitly enables built-in installation | Upstream ZIP URLs in the [manifest](../server/skillhub-app/src/main/resources/builtin-skills/manifest.json). Disabled by default. Enable with `SKILLHUB_BUILTIN_SKILLS_ENABLED=true`. |
| SMTP, enterprise SSO, S3 | A deployer configures the corresponding feature | Configured mail, identity, and storage endpoints. A basic self-hosted deployment can use local accounts and file volumes. |
| Avatar moderation and analytics | A deployer selects and enables a service | Endpoints configured for the instance. [Avatar moderation](skillhub/en/guide/avatar-moderation-configuration.md) · [Analytics](skillhub/en/guide/frontend-analytics.md) |
| OpenClaw, Hermes, DeepSeek Harness | A user configures an agent or installs an optional plugin | The agent's runtime and selected registry. Luma builds of CLI and DSH require your own instance URL. The old upstream default is disabled, and historical installation records are preserved. |
| Metrics and traces | An operator enables forwarding or collection | Configured OTLP, Prometheus, or tracing endpoints. [Observability guide (Chinese)](observability-developer-guide.md) |

## Assets distributed with the source

- [Built-in skills](../builtin-skills/README.md) credit their original authors, sources, and licenses in each skill's `NOTICE.md` and `LICENSE.txt`.
- The [DeepSeek Harness plugin](../plugins/dsh/THIRD_PARTY_NOTICES.md) and [design system icons and components](../design-system/skillhub/THIRD_PARTY_NOTICES.md) keep their respective notices.
- The Web UI self-hosts Inter and JetBrains Mono. Font files and licenses are in [Web fonts](../web/public/fonts/).
- The website hosts its own [delivery and verification marks](skillhub/public/delivery/). The GitHub Actions and Releases cards use the official GitHub Invertocat and link to their respective workflow and release pages. [GitHub brand guidelines](https://brand.github.com/foundations/logo)
- The PyPI card uses the Python Software Foundation's Python logo to identify the client's implementation language and links to the actual PyPI package. [Python logo source](https://www.python.org/community/logos/)
- Compatibility APIs, registry package names, migrations, and test fixtures retain upstream identifiers. Current public instructions direct readers to this repository.
