# Docker Compose 部署

**简体中文** · [English](../en/guide/deployment.md)

## 本机试用

使用发布包安装或在受限网络部署时，见[固定版本安装](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/fixed-release.md#受限网络安装)。

准备 Git、OpenSSL、Python 3 和指向本机 Unix socket 的 Docker Engine 与 Compose v2。在空目录打开 Bash 或 Zsh，执行[落地页的「Docker 安装」](../index.md#local-install)脚本。它从当前 `main` 构建 Server 和 Web，生成权限为 `600` 的 `.env.release`。扫描器、PostgreSQL 和 Redis 使用模板中的镜像。

脚本启动前核对四个端口均绑定到 `127.0.0.1`。打开终端打印的地址，默认为 `http://127.0.0.1:18080`。管理员账号和随机密码保存在 `.env.release`。

### 安装失败后继续

配置生成后保留目录和数据卷。进入原 `luma-skill/skill-hub`，沿用首次安装的 Docker context，按终端报错选择检查命令。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --ps
bash docs/skillhub/.vitepress/theme/install-local.sh --logs
```

如果端口被占用，确认占用方后释放端口，或修改 `.env.release`。调整 `WEB_PORT` 时同时修改 `SKILLHUB_PUBLIC_BASE_URL`，例如 `WEB_PORT=127.0.0.1:28080` 对应 `http://127.0.0.1:28080`。API、PostgreSQL 和 Redis 也可换成未占用的本机端口。保存原项目名、镜像标签和密钥。构建出现 EOF、502 或 DNS 错误时，先看失败步骤。拉取镜像失败要检查 Docker Engine 到镜像仓库的网络。容器内下载 Maven 或 npm 依赖失败要检查构建容器的 DNS 和代理。网络恢复后沿用原目录续跑。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --resume
```

续跑复用同一 Compose 项目和数据卷，重新检查配置并复用可用的构建缓存。若尚未生成配置，处理前置错误后从新的空目录开始，保留原目录供排查。分享日志前去除凭据。

## 正式或自定义部署

1. 首次部署在 `luma-skill/skill-hub` 从 `.env.release.example` 创建 `.env.release` 并设为 `600`。设置本项目的 `COMPOSE_PROJECT_NAME`，更换示例数据库和管理员密码。用 `openssl rand -hex 32` 生成 `SKILLHUB_DOWNLOAD_ANON_COOKIE_SECRET`。使用本地文件存储时清空 `SKILLHUB_STORAGE_S3_ACCESS_KEY` 和 `SKILLHUB_STORAGE_S3_SECRET_KEY`，使用 S3 时填入实际配置。
2. 将 `SKILLHUB_PUBLIC_BASE_URL` 设为实际访问地址。需要本机访问时使用回环端口。在 HTTPS 反向代理后设置 `SESSION_COOKIE_SECURE=true`。记录部署目录、项目名及应用提交。
3. 在专用终端执行下列命令。Compose 优先读取终端中的同名变量，准备好配置后先检查相关覆盖项。

```sh
make validate-release-config
docker compose --env-file .env.release -f compose.release.yml -f compose.luma.yml build server web
docker compose --env-file .env.release -f compose.release.yml -f compose.luma.yml up -d --wait
```

首次登录后，在「后台管理 → 系统配置」配置运营模式、登录规则和通知。验证搜索、真实扫描、发布审核和固定版本下载。套件 Bundle 确认是独立的可选开关，见 [Bundle 导入](./suite-bundle.html)。

## 配置与运维

- **站点品牌**。超级管理员通过「站点与首页 → 名称与标识」设置名称、Logo 和站点链接。Logo 接受小于 1 MB 的 PNG 或 JPEG，浏览器图标由同一 Logo 生成。保存后刷新查看，图片随技能文件存储备份。
- **业务邮件**。SMTP 在 `.env.release` 配置，平台开关、摘要和站点地址在「通知与维护 → 邮件配置」管理。用户仍须在「通知设置」验证收件地址。验收用真实验证码和业务通知校验收件。 [邮件手册](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/notification-email.md)
- **设备授权**。CLI 使用 `SKILLHUB_PUBLIC_BASE_URL` 派生的 `/device`。替代入口、账号以及容器重建细节见 [运维参考](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/09-deployment.md)。子路径部署需对齐 `SKILLHUB_WEB_BASE_PATH`、`SKILLHUB_WEB_API_BASE_URL` 和公开地址。
- **存储与统计**。默认使用本地技能文件卷。按需配置 [S3 兼容存储](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/object-storage.md)、[前端统计](./frontend-analytics.html) 或 [OTLP 日志](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/business-event-logs.md)。
- **集群**。使用 [Kubernetes 部署参考](./kubernetes.html)，同时确认实际镜像和配置来源。

## 升级与恢复

先记录镜像和配置，在同一个停写窗口备份数据库及文件存储。升级保留 Compose 项目名、配置、数据卷和两份 Compose 文件的顺序。重新构建 Server 和 Web 后用 `up -d --wait` 启动，检查迁移日志并读回历史 ZIP、权限及审核记录。修改环境变量同样需要重建受影响的容器。

从快照恢复数据库前，在恢复实例的配置里设置 `BOOTSTRAP_ADMIN_ENABLED=false`，启动后使用源实例的既有账号登录。需保留初始化时，管理员用户 ID 和用户名须对应源库中的同一账号。

应用镜像回退时需要单独检查 Flyway 迁移兼容性。按 [独立恢复演练](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery.md) 先在空库和新卷读回。使用 S3 时备份及恢复同一时间窗口的对象。

上游 `runtime.sh` 和仅使用 `compose.release.yml` 的默认配置安装上游镜像。当前 Luma 界面和业务规则以两份 Compose 文件一起构建的应用为准。
