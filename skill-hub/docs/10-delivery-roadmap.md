# Luma Skill Hub 交付路线图

**简体中文** · [English](10-delivery-roadmap-en.md)

## 当前交付

- **固定版本**。[v1.5.5](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.5) 已发布轻量安装包、`x86_64` 和 `arm64` 离线完整包、同批 CLI `0.3.4` 及校验清单。四个压缩包均已匿名完整下载并通过 SHA-256 校验。见[固定版本安装](./fixed-release.md)。
- **离线安装与恢复**。发布前候选包在腾讯云 Linux x86_64 和原生 Linux ARM64 验证了 Docker Compose 离线安装、续跑，以及单节点 K3s 停写备份和新卷恢复。v1.5.5 正式包还在原生 ARM64 上完成 Docker Compose 和 K3s 启动抽验。见[交付与验证](./skillhub/guide/delivery-evidence.md)。
- **运营与审核**。敏捷、普通、高级三档，支持模式切换预览、技能贡献、成员准入、技能与空间负责人转交。后台异常告警可查看明细和联系对象，页面可见时每五分钟刷新。主链路已在隔离环境验收。见[运营模式](./skillhub/guide/operating-modes.md)。
- **归属与版本**。发布到全局沿用原技能和版本 ID，旧坐标及团队历史版本保留访问规则。历史副本可先盘点，具备同内容和同引用条件的副本可按手册归并。见[全局技能归属](./global-skill-ownership.md)。
- **安装与接入**。落地页提供本机 Docker 安装脚本和 Agent 引导。CLI 可保存 Luma 实例地址，DSH 需要配置实例。Python 客户端可通过 [PyPI](https://pypi.org/project/luma-skill-hub-client/) 安装。见[客户端接入与验收](./client-acceptance.md)。
- **试点证据**。隔离环境已验证扫描、发布审核、历史包读回、迁移失败回滚和恢复后继续发布。测试 OIDC 和 QQ SMTP 验邮已验证。目标企业的 IdP、业务邮件、客户端和恢复耗时需在目标环境验证。见[试点手册](./luma-pilot-delivery.md)。
- **历史固定版验收**。`v1.5.2` 在独立 Linux arm64 环境完成匿名产物校验、登录和两版技能发布读回。拉取故障和端口冲突可在原目录续跑，CLI `0.3.3` 安装历史版本与 ZIP 逐文件一致。首次无缓存安装遇到 Docker Hub 网络故障，恢复依赖拉取后续跑通过。见[固定版本安装](./fixed-release.md)。
- **amd64 历史验收**。`v1.5.3` 在腾讯云 Linux amd64 隔离环境完成 Compose 部署、端口冲突和拉取失败续跑、两版技能读回与 CLI `0.3.4` 历史版逐文件比对。首次无缓存拉取受 GHCR 网络故障影响，恢复网络后在原目录续跑通过。见[固定版本安装](./fixed-release.md)。
- **客户端验收**。Luma CLI 已验证重开进程可使用保存的实例与精确版本。DSH Web 宿主 `0.2.1-rc.3` 与 Luma 源码构建的插件 `0.6.4` 已验证设置保存、宿主重启和按版本安装。ClawHub `0.23.3` 已验证当前版链路，历史版使用 Luma CLI。见[客户端接入与验收](./client-acceptance.md)。
- **Python 客户端**。[PyPI 0.1.2](https://pypi.org/project/luma-skill-hub-client/0.1.2/) 修复同一客户端先查身份再提交的 403，固定客户端的实例地址，保留精确版本错误，并在下载完成后替换目标文件。验收制品已在两个隔离实例验证技能发布、历史版本和凭证隔离，公开文件的 SHA-256 与验收制品一致。

## 下一阶段

| 优先级 | 事项 | 完成标准 |
| --- | --- | --- |
| P1 | 企业试点 | 用企业实际仓库、数据库、存储与备份验证部署和恢复。确认恢复耗时，读回权限、历史 ZIP 和审核记录，再发布并下载一个新版本。验证企业 SSO、业务邮件和目标 Agent 安装。 |

## 暂缓

- Java 包名、Maven 坐标与 Go module/import 路径迁移，启动前评估构建、镜像和既有部署的兼容与回退成本。
