# 客户端接入与验收

先准备一个可访问的 Luma 实例和一个公开测试技能。测试技能至少发布两个内容不同的版本，验收时记下坐标、当前版本、历史版本，以及两个版本下载 ZIP 中各文件的 SHA-256。权限检查另用私有测试技能。安装目录、配置和测试凭证均用本次专用的。

| 客户端 | 接入方式 | 验收要点 |
| --- | --- | --- |
| Luma CLI | [CLI 指南](./skillhub/guide/cli.md) | 保存实例地址，验证新进程可搜索；安装指定历史版本，核对库存和实际文件。 |
| Python | [PyPI 客户端说明](../examples/python/README.md) | 用独立虚拟环境安装发布包；搜索、解析及下载精确版本，检查匿名拒绝和实例间 Token 隔离。 |
| ClawHub CLI | [OpenClaw 集成指南](./openclaw-integration.md) | 显式指定实例；搜索、查看和安装当前版。历史版本安装使用 Luma CLI。 |
| DeepSeek Harness | [DSH 插件说明](../plugins/dsh/README.md) | 在隔离 Web Profile 安装 Luma 插件候选；先验证未填地址时显示断开，再保存实例、搜索并读回安装文件。 |

## Luma CLI

安装待验收的 CLI 包。带子路径部署时，在实例地址中保留子路径。以下命令中的实例、技能和版本应换成自己的值。

```sh
skillhub version --json
skillhub onboard --registry https://skills.example.com/hub --json
skillhub search example-skill --json
skillhub install @global/example-skill --version 1.0.0 --dir ./luma-check --json
skillhub list --dir ./luma-check --json
```

在新进程执行后三条命令。安装成功后，从 `list` 核对版本和路径，并逐文件与历史 ZIP 比较。另用空目录安装不存在的版本，检查退出非零且没有出现技能文件。自动化场景中，`SKILLHUB_TOKEN` 随同匹配的 `SKILLHUB_REGISTRY` 一起设置。涉及多个实例时，逐一验证有效身份，并确认切换实例不会复用上一实例的凭证。

## Python

在独立虚拟环境安装 PyPI 的指定版本，核对发行名 `luma-skill-hub-client` 与导入名 `skillhub_client`。用 [Python 客户端说明](../examples/python/README.md) 中的读回示例指定历史版本，检查不存在的精确版本报错。检查私有技能的拥有者能读取，匿名及未传该实例凭证的请求会被拒绝。

使用 `SKILLHUB_URL` 指定当前实例，`SKILLHUB_TOKEN` 仅对匹配的地址和路径前缀生效。其他实例需提供自己的凭证。若验收提交，使用有 `skill:submit` 和相应空间权限的账号，先查询身份，再提交并读回最终发布状态。PyPI `0.1.1` 同一客户端先查询身份再提交可能返回 403，可用新建的客户端提交。源码版本已将默认 Token 会话改为无 Cookie。

## ClawHub CLI

用实际第三方客户端运行 `search`、`inspect` 和不带 `--version` 的 `install`。每次显式传入 `--registry`，用临时工作目录安装。将本地文件与当前版本 ZIP 比较。`0.23.3` 的 `inspect --version` 和 `install --version` 会访问额外的版本详情路径，该路径未纳入 Luma 的兼容层。固定版本改用上面的 Luma CLI。发布也通过 Luma CLI 或 Web 完成。

## DeepSeek Harness

按 [DSH 插件说明](../plugins/dsh/README.md) 构建并安装候选包。宿主冒烟用于确认候选可加载。在对应 Profile 的技能来源设置里核对默认断开，保存 Luma 地址，搜索公开测试技能并安装到隔离工作区。读回精确版本、实际文件和已安装记录。单独运行匿名 Registry 探针，检查搜索、解析、说明和归档指纹。安全审核接口的匿名拒绝属于权限边界。

## 记录结果

记录客户端版本和来源、Luma 构建、操作系统、只读或写入路径、退出码以及脱敏的输出。分别标记通过、失败、阻塞和未运行。DSH 的插件加载、Registry 探针、实际安装和模型执行分别记结果。只清理本次创建的测试凭证和资源。
