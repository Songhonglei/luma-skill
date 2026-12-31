# Skill Eval 0.1.0 发布核验

发布包见 [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases?q=skill-eval)。以对应版本的文件清单、SHA256SUMS 和镜像摘要为准。历史候选的实测记录只覆盖各自的提交与平台。

## UGLIC 检查 — 安装与发布

| 维度 | 位置 | 复核结果 |
| --- | --- | --- |
| U 易用性 | deploy/pypi/README.md、cli.py | 分开说明工作台与独立 Worker 的依赖、模型费用与登录。新目录初始化成功，重复初始化拒绝覆盖。 |
| G 语法 | deploy、Skill Eval 发布工作流 | Ruff、actionlint、Twine 严格检查通过。 |
| L 逻辑 | deploy/build_release.py | 按同一 Compose 配置生成部署包，中心、初始化与备份使用同一摘要。核对两种架构并从镜像启动、重启验证后才设置版本标签。 |
| I 完整性 | deploy/build_worker.py、deploy/check_source.py | 复用 Worker 文件白名单，保留上游许可、工具锁与 seccomp 配置。macOS arm64 隔离实装，启动参数及 skill-up 0.14.0、Codex CLI 0.162.1 版本通过。 |
| C 边界 | skill-eval-pypi.yml、skill-eval-images.yml | 手动触发，限定 main。镜像与 Python 发布权限分离，PyPI 从同一提交对应的 Release 校验并下载两个发行文件。测试未调用模型。 |

## 随附 Skill 六模块检查

重新检查 `vendor/skill-upper` 与 `examples/label-text`。两份报告的六个模块分别与[上游资产报告](local/audit/vendor-after.json)、[示例报告](local/audit/example.json)逐项相同，均为 0 ERR。18 条和 3 条机器 WARN 的 code 为空，位置、内容与[逐项分类依据](local/audit/skill-release-audit.md)一致。运行时输入输出文件、注释中的反例和简短示例说明均不属于缺失资源或未完成代码。未更改第三方 Skill。

## 验证范围

镜像与安装包的发布结果以当次 [镜像工作流](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-images.yml) 和 [PyPI 工作流](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-pypi.yml) 为准。构建双架构镜像不代表两种宿主都跑过真实模型。原生 Linux x86_64 独立 Worker 的真实模型验收继续暂缓。升级前按[运维指南](../OPERATIONS.md)备份，保留旧版本和配套数据，恢复时用隔离的 Compose 项目验证。
