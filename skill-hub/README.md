# Luma Skill Hub

**简体中文** · [English](README.en.md)

[![Skill Hub CI](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml/badge.svg?branch=main&event=push)](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain)
[![Skill Hub Pages](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-pages.yml/badge.svg?branch=main&event=workflow_dispatch)](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-pages.yml?query=branch%3Amain)
[![Python 客户端 PyPI 版本](https://img.shields.io/pypi/v/luma-skill-hub-client.svg?label=PyPI)](https://pypi.org/project/luma-skill-hub-client/)

自托管的 Agent 技能库。团队可以发布、审核和分发技能与套件，按空间管理访问权限，或用单一全局空间简化运营。

[部署与运维](docs/skillhub/guide/deployment.md) · [用户指南](docs/skillhub/guide/index.md) · [第三方依赖](docs/dependencies.md) · [项目落地页](https://songhonglei.github.io/luma-skill/skill-hub/)

[固定版发布](https://github.com/Songhonglei/luma-skill/releases) · [独立验收记录](docs/skillhub/guide/delivery-evidence.md) · [Apache-2.0 应用源码许可](LICENSE)

**[v1.7.0](https://github.com/Songhonglei/luma-skill/releases/tag/v1.7.0)** 新增[在线创作](docs/skillhub/guide/skill-publish.md)、[可选语义搜索](docs/skillhub/guide/skill-discovery.md)、[版本反馈与统计](docs/skillhub/guide/social.md)、[默认团队与离职交接](docs/skillhub/guide/operating-modes.md)。升级前请阅读[迁移说明](docs/10-delivery-roadmap.md)。

![Luma Skill Hub 首页，展示搜索、热门下载和最新发布](docs/skillhub/public/screenshots/luma-home.png)

首页支持搜索和浏览。技能详情提供版本、文件和安装命令。截图使用本机验收示例数据。

<details>
<summary>查看更多界面</summary>

**运营模式** · 超级管理员可比较敏捷、普通和高级三档，并在切换前检查影响。

![后台设置里的三档运营模式](docs/skillhub/public/screenshots/luma-operating-modes.png)

**移动端发布** · 上传包、设置可见范围并提交。

<img src="docs/skillhub/public/screenshots/luma-publish-mobile.png" width="300" alt="移动端技能包上传与发布">

</details>

## 交付与兼容验证

| 核验项 | 可查阅的依据 |
| --- | --- |
| 自动检查 | GitHub Actions 运行 Web、Server、Compose、Python 客户端、本机安装器和端到端检查。 [CI 记录](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain) |
| 固定版本 | 固定版发布流程生成轻量安装包、分架构离线包、同批 CLI 和 `SHA256SUMS`。 [固定版发布](https://github.com/Songhonglei/luma-skill/releases) |
| 安装与恢复 | Compose 支持预加载镜像后离线安装。K3s 已验证从缓存启动，并将 PostgreSQL 和技能文件恢复到新卷。 [固定版安装](docs/fixed-release.md) · [Kubernetes 运维](deploy/k8s/README.md) |
| 客户端与认证 | Python 客户端通过 PyPI 分发，支持 Python 3.10 及以上。已在隔离环境验证 OIDC 登录、ClawHub 当前版安装和 DSH 保存配置后重启安装。 [接入与独立验收](docs/skillhub/guide/delivery-evidence.md) |

## 运营与审核

- **敏捷**。全员共用一个空间，自己的公开技能通过安全检查后直接生效，贡献交给技能所有者审核。
- **普通**。全员共用一个空间，平台管理员审核公开发布。
- **高级**。按空间管理技能与成员，团队和全局分别审核。

选择方式和降档影响见 [运营模式](docs/skillhub/guide/operating-modes.md)。申请人从「控制台 → 申请与审核 → 我的申请」跟进，处理人从「审核中心」处理审核或接受技能转交。

超级管理员在「后台管理 → 异常告警」查看待审超一天、无人可审、扫描失败和扫描超时，点击指标卡查看明细和联系对象。页面可见时每 5 分钟自动刷新，也可手动刷新。[审核与异常告警](docs/skillhub/guide/review.md)

## 安装

固定版部署从 [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases/latest) 下载并校验安装包，使用预构建镜像。受限网络可从提供离线包的版本中选择 `x86_64` 或 `arm64`，导入镜像后直接安装，失败后可在原目录续跑。[固定版本安装](docs/fixed-release.md)

从源码体验时，准备 Git、OpenSSL、Python 3、Docker Engine 和 Compose v2。在空目录的 Bash 或 Zsh 中，执行[落地页的「Docker 安装」脚本](https://songhonglei.github.io/luma-skill/skill-hub/#local-install)。Web 默认在 `http://127.0.0.1:18080`，管理员账号和随机密码保存到权限为 `600` 的 `.env.release`。

安装中断时，在原 `luma-skill/skill-hub` 目录按[部署指南](docs/skillhub/guide/deployment.md#安装失败后继续)检查并续跑。正式部署及升级同样从[部署指南](docs/skillhub/guide/deployment.md)开始，并按[备份与恢复](#备份与恢复)保留数据。

## 发布技能

「发布技能」支持 ZIP、技能文件夹和公开外部链接。链接支持 GitHub、ClawHub、腾讯 SkillHub 和 Skills.sh。GitHub 优先使用目标文件夹或 `SKILL.md` 页面地址。包内长描述会预填为可编辑的页面简述，包内原文随技能包保留。已发布的外部版本可在详情中打开原始来源。

GitHub 仓库归档下载上限为 20 MiB，技能包还受解压大小及文件数量限制。归档过大时，可单独下载目标文件夹，保留根目录的 `SKILL.md`，再走「本地上传」。

## 备份与恢复

Kubernetes 使用内置 PostgreSQL 和本地存储时，可用 `deploy/k8s/snapshot.sh` 做同版备份和独立恢复。[Kustomize 备份与恢复](deploy/k8s/README.md#备份与恢复)

自带 PostgreSQL 和本地文件存储的部署需成套备份。启用 S3 时，将文件存储步骤换为相同时间窗口的桶快照或备份，并保留对象键和前缀。

1. 在维护窗口暂停发布、审核及其他写入，等待正在处理的任务进入终态。保存受限的 `.env.release` 和 Server、Web 镜像标识。
2. 从同一实例用 `pg_dump -Fc` 导出 PostgreSQL，再将 Server 的 `/var/lib/skillhub/storage` 数据卷归档，保留文件路径和权限。用 `docker inspect` 核对实际挂载和卷名，将数据库备份及文件归档保存到同一批次。
3. 用独立的 Compose 项目名、端口和新数据卷启动恢复实例。先启动 PostgreSQL，用 `pg_restore --exit-on-error --no-owner --no-privileges` 恢复到空库，再恢复技能文件至目标卷。先把该实例的邮件指向测试收件环境，将 `BOOTSTRAP_ADMIN_ENABLED` 设为 `false` 后再启动 Server 和 Web。
4. 使用源实例已有账号登录恢复实例，核对版本清单、批准和审计记录，下载历史 ZIP 比对内容，并用有权账号和无权账号分别验证访问。会话和临时缓存由新实例重新建立，用户重新登录。

## CLI

页面提供可复制的 `skillhub` 命令。从本仓库[构建 CLI](cli/RELEASE.md)，然后指定自己的 Registry。

```sh
make cli-install build-cli
npm install --global "$PWD/cli"
skillhub onboard --registry http://127.0.0.1:18080
skillhub search calendar
```

也可以运行 `skillhub onboard`，按提示输入远程实例地址。DSH 插件也需配置实例地址，见[接入说明](plugins/dsh/README.md)。

固定版本安装包和 CLI 的下载、校验及安装步骤见[固定版本安装](docs/fixed-release.md)。

## Python 客户端

[Python 客户端](examples/python/README.md)用于搜索、下载固定版本与提交技能包。安装后，按[接入指南](docs/client-acceptance.md)指定自己的 Luma 实例。

```sh
python3 -m pip install luma-skill-hub-client
```

## 开发与检查

```sh
cd web
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

- [文档总览](docs/README.zh-CN.md) · [交付路线图](docs/10-delivery-roadmap.md) · [界面改版记录](docs/luma-enterprise-plan.md)
- [本机试点交付与验收](docs/luma-pilot-delivery.md)
- [部署配置参考](docs/09-deployment.md)
- [上游源码与许可](UPSTREAM.md) · [报告安全问题](SECURITY.md)

### 预览落地页

在本目录执行 `cd docs/skillhub && npm ci && npm run dev`。对外发布时，在仓库 Settings → Pages 将 Source 选为 GitHub Actions，再从 main 手动运行 [Skill Hub Pages](../.github/workflows/skill-hub-pages.yml)。页面与用户指南共用一次构建。
