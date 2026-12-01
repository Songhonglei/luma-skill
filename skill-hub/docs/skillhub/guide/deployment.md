# Docker Compose 部署

在 `luma-skill/skill-hub` 目录使用 Docker Engine 和 Compose v2。应用镜像从当前源码构建，扫描器、PostgreSQL 和 Redis 使用配置中的镜像。完整的本机命令和升级备份检查见 [项目 README](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/README.md)。

## 准备与启动

1. 首次部署从 `.env.release.example` 创建 `.env.release`，权限设为 `600`。换掉示例数据库和管理员密码，记录部署目录、Compose 项目名和应用提交。
2. 配置浏览器实际访问的 `SKILLHUB_PUBLIC_BASE_URL`。本地端口绑定到 `127.0.0.1`，正式部署在 HTTPS 反向代理后设置 `SESSION_COOKIE_SECURE=true`。域名、TLS 和代理由部署方配置。
3. 用同一份环境文件和同一个项目名执行以下命令。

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

应用镜像回退时需要单独检查 Flyway 迁移兼容性。按 [独立恢复演练](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery.md) 先在空库和新卷读回。使用 S3 时备份及恢复同一时间窗口的对象。

上游 `runtime.sh` 和仅使用 `compose.release.yml` 的默认配置安装上游镜像。当前 Luma 界面和业务规则以两份 Compose 文件一起构建的应用为准。
