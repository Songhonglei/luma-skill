# 客户端接入与验收

**简体中文** · [English](client-acceptance-en.md)

先准备一个可访问的 Luma 实例和一个公开测试技能。测试技能至少发布两个内容不同的版本，验收时记下坐标、当前版本、历史版本，以及两个版本下载 ZIP 中各文件的 SHA-256。权限检查另用私有测试技能。安装目录、配置和测试凭证均用本次专用的。

| 客户端 | 接入方式 | 验收要点 |
| --- | --- | --- |
| Luma CLI | [CLI 指南](./skillhub/guide/cli.md) | 保存实例地址，验证新进程可搜索；安装指定历史版本，核对库存和实际文件。 |
| Python | [PyPI 客户端说明](../examples/python/README.md) | 用独立虚拟环境安装发布包；搜索、解析及下载精确版本，检查匿名拒绝和实例间 Token 隔离。 |
| ClawHub CLI | [OpenClaw 集成指南](./openclaw-integration.md) | 显式指定实例；搜索、查看和安装当前版。历史版本安装使用 Luma CLI。 |
| DeepSeek Harness | [DSH 插件说明](../plugins/dsh/README.md) | 用 Luma 构建的插件包，在隔离 Profile 验证默认断开、设置保存、宿主重启和实际安装。 |

## Luma CLI

从 [Luma v1.5.2 Release](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.2) 下载 `luma-skillhub-cli-v1.5.2.tgz`，按[固定版本指南](./fixed-release.md)校验并安装。该包的 CLI 版本为 `0.3.3`。验收其他发布版时使用对应的包。以下命令中的实例、技能和版本应换成自己的值。

`0.3.4` 起，`skillhub install --help` 显示 `--version`。使用 `0.3.3` 时可运行 `skillhub help install` 查看。安装后核对库存，并与目标版本 ZIP 逐文件比对。

```sh
skillhub version --json
skillhub onboard --registry https://skills.example.com/hub --json
skillhub search example-skill --json
skillhub install @global/example-skill --version 1.0.0 --dir ./luma-check --json
skillhub list --dir ./luma-check --json
```

在新进程执行后三条命令。安装成功后，从 `list` 核对版本和路径，并逐文件与历史 ZIP 比较。另用空目录安装不存在的版本，检查退出非零且没有出现技能文件。自动化场景中，`SKILLHUB_TOKEN` 随同匹配的 `SKILLHUB_REGISTRY` 一起设置。涉及多个实例时，逐一验证有效身份，并确认切换实例不会复用上一实例的凭证。

使用 CLI `0.3.5` 及以上版本时，另建同名前缀目录 `./luma-check-backup`，分别安装后核对相对路径和绝对路径只返回目标目录。修改测试技能中的一个文件，确认状态为 `modified`。移走入口文件后核对 `missing`。使用缺少校验记录的旧安装核对 `unverified`。检查期间库存与其余目录应保持原样。分别按用户和项目范围安装到实际使用的 Agent，打开 Agent 确认可以发现并使用技能。

## Python

在独立虚拟环境安装待验收的 wheel 或 PyPI 指定版本，核对发行名 `luma-skill-hub-client` 与导入名 `skillhub_client`。用 [Python 客户端说明](../examples/python/README.md) 中的读回示例指定历史版本，核对下载 ZIP 的 SHA-256。分别解析、下载不存在的精确版本，确认异常含服务端错误提示，且未写入文件。检查私有技能的拥有者能读取，匿名及未传该实例凭证的请求会被拒绝。

为每个实例新建客户端。`SKILLHUB_URL` 要填完整基址，包含部署子路径。`SKILLHUB_TOKEN` 只用于该基址。验收多个实例时，先确认未设置第二个实例的 Token 无法读到其私有技能，再传入该实例自己的 Token 并读回。验收提交使用有 `skill:submit` 和相应空间权限的账号，同一客户端先调用 `whoami()`，再提交。需要审核时，由另一位有权限的账号审核，随后查询精确版本详情并确认状态为 `PUBLISHED`。版本 `0.1.1` 在同一对象上可能返回 403，可改用新建的客户端提交。

## ClawHub CLI

用 `npx clawhub@0.23.3` 运行 `search`、`inspect` 和不带 `--version` 的 `install`。每次显式传入 `--registry`，用临时工作目录安装。将本地文件与当前版本 ZIP 比较。带 `--version` 的查看和安装可能返回 401，带只读凭证直查时也可能返回 404。固定版本使用上面的 Luma CLI。发布通过 Luma CLI 或 Web 完成。

## DeepSeek Harness

独立验收使用宿主 Web `0.2.1-rc.3` 和 Luma 源码构建的插件 `0.6.4`。按 [DSH 插件说明](../plugins/dsh/README.md) 构建并把本地包安装到隔离 Profile，选用专用工作区。首次预览点「继续」，出现模型引导「开始使用」时可按 Esc 关闭。

1. 打开「插件 → @astron-team/skillhub-dsh → SkillHub 设置 → 技能来源」，确认默认断开，然后添加 Luma 基址并保存。
2. 切换页面再打开设置，读回当前地址。完全退出宿主并以同一 Profile 启动，再读回一次。
3. 在「技能中心」搜索公开测试技能，打开详情，选择「安装 → 仅此项目 → 安装到此项目」。在「我的技能」核对版本和已安装记录，并与 Registry 下载的 ZIP 逐文件比较。

另运行匿名 Registry 探针，检查搜索、解析、说明和归档指纹。安全审核接口的匿名拒绝属于权限边界。

## 记录结果

记录客户端版本和来源、Luma 构建、操作系统、只读或写入路径、退出码以及脱敏的输出。分别标记通过、失败、阻塞和未运行。DSH 的插件加载、Registry 探针、实际安装和模型执行分别记结果。只清理本次创建的测试凭证和资源。
