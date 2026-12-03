# 交付与验证

## 公开制品

| 项目 | 可核验的内容 |
| --- | --- |
| GitHub Actions | Web、Server、Python 客户端和 Compose 检查，以及本机安装、备份恢复和审核流程的端到端测试。 [CI 运行记录](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain) |
| 固定版本 | 每个固定版提供安装包、同批 CLI 和 `SHA256SUMS`。发布说明列出源提交、构建记录和 Server、Web 两份 GHCR 镜像摘要。 [最新固定版制品](https://github.com/Songhonglei/luma-skill/releases/latest) |
| PyPI | Python 客户端 `0.1.2` 提供 wheel 和源码包，要求 Python 3.10 及以上。公开下载的两个文件均与验收制品的 SHA-256 一致。 [PyPI 文件与哈希](https://pypi.org/project/luma-skill-hub-client/0.1.2/#files) · [发布变更](https://github.com/Songhonglei/luma-skill/pull/76) |
| 源码许可 | 应用源码采用 Apache-2.0。组件许可及上游归属随源码提供。 [许可证](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/LICENSE) · [来源与许可](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/UPSTREAM.md) |

## 独立验收

2026 年 12 月，独立测试在隔离环境使用公开制品或固定镜像。下表列出各路径的验收结果。

| 路径 | 已验证的结果 |
| --- | --- |
| 固定版安装 | `v1.5.2` 在 Linux arm64、`v1.5.3` 在 Linux amd64 完成安装、登录和两版技能读回。解除端口冲突或恢复镜像源访问后，按原配置续跑通过。 |
| Luma CLI `0.3.3` | 保存实例后，新进程能搜索并安装历史版。安装目录与精确版本 ZIP 逐路径、逐字节一致，含隐藏文件。 |
| ClawHub CLI `0.23.3` | 搜索、查看和安装当前发布版通过。固定历史版使用 Luma CLI。 |
| DeepSeek Harness Web `0.2.1-rc.3` | Luma 源码构建的插件 `0.6.4` 从干净 Profile 启动时默认断开。界面保存地址并重启后可读回，安装文件与 Registry ZIP 一致。 |

Python 客户端另用两个隔离实例验证同一对象提交、经过审核后发布、跨实例 Token 隔离及历史 ZIP 下载。按[客户端验收指南](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/client-acceptance.md)可复查步骤和版本边界。

## 部署候选验证

- 固定安装器在 Linux arm64 验证了缺镜像提示及离线续跑。全部镜像到位后，安装器从缓存启动，并核对 Web API 和管理员登录。[固定版本安装](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/fixed-release.md#受限网络安装)
- Linux amd64 K3s 验证了五镜像归档和缓存启动。数据库和技能文件恢复到新命名空间与新卷后，两版历史 ZIP 字节一致，权限和审核记录可读回，新版本可以发布。异常告警的访问权限及五分钟刷新通过。[Kubernetes 部署与恢复](./kubernetes.md)

## 身份接入 {#identity-integrations}

支持配置 OpenID Connect（OIDC）企业单点登录和 GitHub OAuth 登录。OIDC 已在隔离环境验证登录，目标企业需用实际身份提供方及角色映射复验。可用的登录方式由部署方配置。 [登录配置](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/09-deployment.md#8-oidc-登录配置) · [企业接入与试点手册](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/luma-pilot-delivery.md)
