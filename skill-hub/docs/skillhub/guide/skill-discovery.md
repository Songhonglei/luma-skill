# 搜索与安装技能

**简体中文** · [English](../en/guide/skill-discovery.md)

从已有注册中心找到一个技能，确认可用版本，再安装到实际使用的 Agent。搜索结果、网页详情和本地安装是三个不同环节；看到卡片不等于已经安装。

## 开始前

公开（PUBLIC）技能可匿名浏览；检索空间成员可见（NAMESPACE_ONLY）技能时，须登录正确实例并具备对应成员资格。普通市场搜索不收录私有（PRIVATE）技能，所有者须从“我的技能”查看和管理，不应通过反复修改关键词排查私有技能。搜索边界见[全文搜索查询](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/server/skillhub-search/src/main/java/com/iflytek/skillhub/search/postgres/PostgresFullTextQueryService.java)。准备 CLI 和 Agent 的步骤见[快速开始](../quickstart.md)。以下路径相对于实际部署地址，不固定开发端口。

## 在网页查找

v1.7.0 在网页上以 `pdf-reader@global` 展示技能。精确搜索和 CLI 安装使用完整标识 `@global/pdf-reader`，可在技能详情页复制。

1. 知道名称时，输入名称、关键词或完整坐标，例如 `@global/pdf-reader`。完整坐标只查这一项。高级模式下可在技能库输入 `@team pdf` 限定空间，替换为实际空间编码。
2. 知道要做什么时，直接输入“把录音变成文字”。自动搜索会提取关键词并使用站点词表。站点启用语义搜索后，还能按用途查找公开技能。空间内可见技能仍按关键词检索。
3. 勾选“仅关键词”可关闭本次搜索的同义词扩展与模型调用。搜索框保留原文。模型超时会显示提示，并保留关键词结果。
4. 点击标签缩小范围，再次点击取消。可按相关性、下载量或最新排序。打开卡片核对版本、文件和依赖。示例与环境要求由作者填写，实际安装前仍需自行确认。
5. 搜索词、空间、标签、排序与仅关键词选项可随网址分享。输入上限为 240 个字符。请勿输入密钥、客户资料或其他敏感信息。

启用语义搜索后，站点向配置的模型服务发送公开技能名称、简介及任务描述。费用由站点承担。使用本地模型时也请遵守所在团队的数据规则。

## 仅查看收藏

登录后在搜索页启用“仅收藏”；未登录时会引导登录。此模式在已获取的收藏中按名称、摘要、空间和 slug 匹配关键词，不使用普通服务端全文搜索。可按空间和下载量筛选/排序；“相关性”和“最新”均按更新时间排序。当前收藏分支不应用标签过滤，使用标签检索时先关闭“仅收藏”。

“我的收藏”位于 `/dashboard/stars`，提供分页浏览；详细操作见[收藏、评分与通知](./social.md)。

## 从详情决定安装范围

核对技能说明是否匹配任务，以及所需脚本、工具和服务是否可用。安装坐标使用 `@namespace/slug`，展示名变化不会改变坐标。

“关联套件”表示该技能被当前用户可见的套装收录。进入详情可查看入口/普通成员身份及配套成员；同一技能可能属于多个套装。需要整套使用时进入[技能套装指南](./skill-suites.md)，否则可以单独安装。

## 用 CLI 安装并确认

以下坐标是示例，先替换为实际搜索结果；默认注册中心与自托管实例不能混为一谈。

```bash
skillhub search pdf
# 在目标项目根目录安装给 Codex
skillhub install @team/example-skill --scope project --agent codex
skillhub list --agent codex
# 需要复现特定版本时显式指定
skillhub install @team/example-skill --version 1.0.0 --scope project --agent codex
```

CLI 普通搜索返回 Skill，不搜索 Suite。`search` 不提供网页全部筛选参数，使用 `skillhub help search` 核对支持的参数。私有实例可为每条命令追加 `--registry https://skillhub.example.com`。

安装成功后检查输出目录和 `SKILL.md`，让 Agent 发现该技能并提出实际任务。下载 ZIP 只是获得文件，并不会自动放入 Agent 目录。更新、目标冲突、版本保护和卸载参见 [CLI 使用参考](./cli.md)。

## 找不到或无法安装时

| 现象 | 检查与处理 |
| --- | --- |
| 搜索为空 | 清除标签、空间和仅收藏条件，再尝试短关键词；确认连接的是正确实例 |
| 同事可见而自己不可见 | 核对登录身份与空间成员权限；PRIVATE 不对全部成员开放 |
| 刚提交的版本没有出现 | 在“我的技能”检查本次版本的扫描/审核状态；提交不等于发布，索引更新也可能延迟 |
| 卡片可见但下载失败 | 重新打开详情核对版本、权限和当前资源状态；保留错误信息与 requestId |
| 安装后 Agent 找不到 | 对照 CLI 输出检查项目根目录、scope、agent 及 `SKILL.md`；按 Agent 机制重新加载 |

不要把搜索排名当作安全或质量认证；阅读说明、版本与扫描结果后再选择。

## 搜索接口边界

```text
GET /api/web/skills?q=pdf&namespace=team&label=data-processing&sort=downloads&page=0&size=20
```

`q`、`namespace`、`label` 可选；API 的 `label` 可重复传入，网页选择器则是单选。`sort` 使用 `relevance`、`downloads` 或 `newest`，页码从 0 开始。API 默认每页 20 项，网页每页 12 项。接口返回 `items`、`total`、`page`、`size` 并遵循当前身份可见范围；实际响应外层封装以实例 OpenAPI 为准。

## 图示与界面参考

![概念图](/diagrams/skill-discovery-concept.png)

![操作截图](/screenshots/skill-discovery-search.png)

![流程图](/diagrams/skill-discovery-flow.png)
