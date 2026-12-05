# 文档总览

**简体中文** · [English](README.md)

[项目 README](../README.md) · [项目落地页](https://songhonglei.github.io/luma-skill/skill-hub/)

使用流程看文档站，开发和运维看仓库手册，精确行为以源码和测试为准。编号设计文档记录设计思路，功能是否已交付可查[交付路线图](10-delivery-roadmap.md)。

## 使用与发布技能

| 事项 | 文档 |
| --- | --- |
| 安装并使用第一个技能 | [快速开始](skillhub/quickstart.md) |
| CLI 登录、安装、升级和同步 | [CLI](skillhub/guide/cli.md) |
| 安装和使用技能套件 | [技能套件](skillhub/guide/skill-suites.md) |
| 上传套件及成员包 | [Bundle 导入](skillhub/guide/suite-bundle.md) |
| 发布技能和管理版本 | [技能发布](skillhub/guide/skill-publish.md) |
| 管理访问与审核 | [空间](skillhub/guide/namespace.md) · [审核与异常告警](skillhub/guide/review.md) |
| 排查登录、安装或配置问题 | [常见问题](skillhub/faq.md) |

## 部署与运维

- [运营模式](skillhub/guide/operating-modes.md) · [固定版本安装](fixed-release.md) · [交付与验证](skillhub/guide/delivery-evidence.md)
- [Docker 部署与升级](skillhub/guide/deployment.md) · [Kubernetes](skillhub/guide/kubernetes.md) · [部署配置参考](09-deployment.md)
- [第三方依赖和外部服务](dependencies.md) · [对象存储](object-storage.md) · [SMTP 和密码重置](19-smtp-password-reset-email-setup.md)
- [安全扫描](security-scanning.md) · [前端统计](skillhub/guide/frontend-analytics.md) · [可观测性](observability-developer-guide.md) · [私有 SSO 接入](12-private-sso-integration-playbook.md)

## 开发与集成

- [贡献指南（英文）](../CONTRIBUTING.md) · [开发流程](dev-workflow.md) · [工程规范](../.trellis/spec/index.md)
- [系统架构](01-system-architecture.md) · [领域模型](02-domain-model.md) · [API 设计](06-api-design.md)
- [技能包协议](07-skill-protocol.md) · [生命周期](14-skill-lifecycle.md) · [套件语义](25-skill-suites.md) · [发布草稿](27-authoring-drafts.md)
- [Agent 接入](skillhub/guide/runtime-integration.md) · [OpenClaw](openclaw-integration.md) · [Hermes](hermes-integration.md) · [DeepSeek Harness](dsh-integration.md)
- [客户端接入与验收](client-acceptance.md) · [Python 客户端（英文）](../examples/python/README.md)

## 路线图与验收

- [交付路线图](10-delivery-roadmap.md) · [本机试点与升级检查](luma-pilot-delivery.md) · [界面改版记录](luma-enterprise-plan.md)
- 路线图、计划、带日期的设计提案、`research/` 调研和测试报告记录各阶段的决策或证据。使用前核对实现状态。示例见[内置技能计划](21-official-starter-skills-plan.md)和[可观测性建设计划](2026-07-31-observability-construction-plan.md)。

更新已配对的文档时，同时核对两种语言的内容、导航和命令。文档站在 `docs/skillhub` 中执行 `npm ci` 和 `npm run build`，检查渲染和链接。
