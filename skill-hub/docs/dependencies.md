# 第三方依赖与外部服务

**简体中文** · [English](dependencies-en.md)

Luma Skill Hub 源自 iFlytek SkillHub v0.2.28。原始提交和 Apache-2.0 许可见 [来源说明](../UPSTREAM.md)。LumaSkill 标识使用独立的 [MIT 许可证](../../assets/brand/LICENSE)。

## 运行与构建

| 依赖 | 用途 | 配置或版本来源 |
| --- | --- | --- |
| Java 21、Spring Boot、Maven | Server 的构建、API、安全、数据访问与定时任务 | [Server POM](../server/pom.xml)和各模块 POM。Flyway 管理数据库迁移 |
| PostgreSQL、Redis | 持久化业务、会话、缓存和异步任务 | [Compose 环境模板](../.env.release.example)。保留 PostgreSQL 及技能文件备份 |
| Node.js、pnpm、React、Vite、Nginx | 构建和提供 Web 界面、代理 API | [Web manifest](../web/package.json)、[锁文件](../web/pnpm-lock.yaml)、[镜像构建文件](../web/Dockerfile) |
| TanStack、Radix、i18next、Markdown 和图表工具 | Web 请求状态、导航、交互、翻译及文档预览 | Web manifest 和锁文件，包括按需加载模块与传递依赖 |
| Scanner、Cisco AI Skill Scanner | 扫描上传的技能和文件 | Compose、Helm 和 Kustomize 默认固定为 `ghcr.io/iflytek/skillhub-scanner:v0.2.28`。Compose 用 `SKILLHUB_SCANNER_VERSION` 独立锁定标签。源码构建使用 [Scanner Dockerfile](../scanner/Dockerfile) |
| Node.js、Bun、CLI 库 | 构建、连接实例与本地安装技能 | [CLI manifest](../cli/package.json)、[锁文件](../cli/bun.lock)。上游 npm 包是兼容分发选项 |
| Skopeo | 固定版本发版时按摘要复制单架构 OCI 镜像 | 从发版运行器的软件源安装，仅用于构建离线归档。[Skopeo](https://github.com/containers/skopeo) |
| VitePress、Vue | 构建中英文使用指南和落地页 | [文档 manifest](skillhub/package.json)、[锁文件](skillhub/package-lock.json)。仅用于文档构建 |
| Python、Requests | Python 示例客户端对接 Registry | [包元数据](../examples/python/pyproject.toml)。与服务端部署独立 |
| Shields.io | GitHub README 展示 PyPI 当前版本徽章 | 仅用于公开 README。版本详情以 [PyPI 项目页](https://pypi.org/project/luma-skill-hub-client/)为准 |

Server、Web 和可选 GitHub 同步镜像由 Luma 源码构建。Docker 基础镜像、固定标签的上游 Scanner 和包仓库用于构建或部署，内网可通过镜像同步及仓库代理提供。依赖明细和版本以清单及锁文件为准。

## 可选出站连接

| 场景 | 何时使用 | 连接目标或说明 |
| --- | --- | --- |
| 外链导入 | 用户提交公开技能链接时 | GitHub、ClawHub、腾讯 SkillHub、Skills.sh 及其下载服务 |
| GitHub 同步 | 运营者配置启用且主动采集时 | GitHub API 与归档服务。可选 Go worker 用于抓取和分析仓库。 [同步运维](github-sync-operations.md) |
| 内置技能 | 部署方显式启用内置技能安装后 | [清单](../server/skillhub-app/src/main/resources/builtin-skills/manifest.json)内的上游 ZIP 地址。默认关闭，使用 `SKILLHUB_BUILTIN_SKILLS_ENABLED=true` 启用 |
| SMTP、企业 SSO、S3 | 在部署配置中启用相应功能 | 部署方配置的邮箱、身份提供方和存储端点。基础自托管可使用本地账户及本地文件卷 |
| 头像机器审核和统计 | 部署方选用服务并启用 | 由实例配置指定。 [头像审核](skillhub/guide/avatar-moderation-configuration.md)、[统计](frontend-analytics-integration.md) |
| OpenClaw、Hermes、DeepSeek Harness | 用户配置 Agent 或安装可选插件 | Agent 自己的运行环境和指定 Registry。Luma 源码构建的 CLI 和 DSH 需要自己的实例地址。上游旧地址停用，历史安装记录保留 |
| 指标与追踪 | 运维启用转发或采集时 | 部署方指定的 OTLP、Prometheus 或追踪端点。 [可观测性指南](observability-developer-guide.md) |

## 随源码分发的资源

- [内置技能](../builtin-skills/README.md)的原作者、来源和许可以各技能的 `NOTICE.md` 和 `LICENSE.txt` 为准。
- [DeepSeek Harness 插件](../plugins/dsh/THIRD_PARTY_NOTICES.md)与[设计系统图标和组件](../design-system/skillhub/THIRD_PARTY_NOTICES.md)各自保留声明。
- Web 自托管 Inter 和 JetBrains Mono。字体及许可证位于 [Web fonts](../web/public/fonts/)。
- 落地页的[交付与验证标识](skillhub/public/delivery/)随站点托管。GitHub Actions 和 Releases 使用 GitHub 官方 Invertocat，链接到对应的工作流与发布页。[GitHub 品牌指南](https://brand.github.com/foundations/logo)
- PyPI 卡片使用 Python Software Foundation 的官方 Python 图形标识，表示客户端以 Python 实现，卡片链接到 PyPI 上的实际发行包。[Python 标识来源](https://www.python.org/community/logos/)
- 兼容 API、注册中心包名、迁移和测试夹具保留上游标识。它们用于客户端兼容或回归，公开的当前使用说明统一指向本仓库。
