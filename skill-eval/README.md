# Luma Skill Eval

**简体中文** · [English](README.en.md)

[![Skill Eval CI](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-checks.yml/badge.svg?branch=main&event=push)](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-checks.yml?query=branch%3Amain)
[![MIT](https://img.shields.io/badge/License-MIT-1754D8)](LICENSE)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose%20v2-1671E8)](#快速开始)

自托管的 Agent Skill 评测工作台。上传 Skill，维护可复用的评测集，用相同案例对比不同版本的表现。

**[项目首页](https://songhonglei.github.io/luma-skill/skill-eval/)**　·　[快速开始](#快速开始)　·　[界面预览](#界面预览)　·　[案例审查](docs/CASE-REVIEW.md)　·　[部署与运维](docs/OPERATIONS.md)

[![版本对比示例。5 个案例中，修订 3 修复了 2 个，但新增 1 个失败。点击打开交互示例。](docs/site/images/banner.png)](https://songhonglei.github.io/luma-skill/skill-eval/)

示例中，通过率从 **60% 升到 80%**，原本通过的「保留换行」却失败了。打开[交互示例](https://songhonglei.github.io/luma-skill/skill-eval/)，点「新增失败」就能定位这条变化。

## 快速开始

使用 Docker Compose v2 自托管，适合单管理员。可从 [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases?q=skill-eval) 下载带镜像摘要的部署包，解压后执行 `docker compose up -d --wait`。下方为源码构建方式，需要 Git，并能访问 GitHub、容器镜像源、npm 和 PyPI。

### 1. 启动工作台

```bash
git clone --depth 1 https://github.com/Songhonglei/luma-skill.git
cd luma-skill/skill-eval
docker compose up -d --build
```

打开 [本机工作台](http://127.0.0.1:8765/)，设置管理员密码。Compose 会初始化 PostgreSQL、实例密钥和内置 Worker。

### 2. 登录 Agent

在同一终端运行以下命令，按提示完成 Codex 登录。凭据保存在 Worker 的专用数据卷。

```bash
docker compose exec -it worker codex login --device-auth
```

在「系统配置」选择 Worker 连接，填写可用的模型名称并保存。**检查连接、生成案例和运行评测会调用模型，可能产生费用。** 仅运行可信的 Skill、脚本和附件。

### 3. 跑通内置示例

1. 在空白 Skills 列表点「添加示例」。已有 Skill 时，可上传 [label-text 目录](examples/label-text/)。
2. 打开随附的评测集，核对英文大小写、中文标点、空文本三个案例的输入与预期，点击「保存并启用」。
3. 回到 Skills，点「评测」并确认。打开「评测记录 → 详情」，查看实际回复、断言和原始报告。

要测试自己的 Skill，上传含 `SKILL.md` 的目录或 ZIP。已有案例可导入含唯一 `evals/eval.yaml` 的评测包或 `evals.json`。也可让 Agent 生成草稿，审查并启用后再评测。

## 界面预览

以下截图来自本地工作台，使用示例数据。点击图片可查看原图。

查看 [报告判读、分项清单与停用恢复](docs/REPORT-AND-GOVERNANCE-PLAN.md#操作说明)。

### 查看报告

打开评测详情，优先查看首个失败案例。切换「任务输入」和「实际回复」时，判定依据始终在下方。长报告可在独立窗口阅读。

![案例回复与判定依据](docs/site/images/report.png)

<details>
<summary>分项核验与执行时间线</summary>

点击分项或执行事件中的案例名，可直接定位到对应案例。

![分项通过率、覆盖率和执行时间线](docs/site/images/timeline.png)

</details>

### 逐条比较版本

为同一 Skill 上传新修订，复用原评测集。运行后在详情点「版本对比」。条件可比时优先展示有变化的案例，点击「对照回复」查看差异。系统会核对评测集内容、案例编号、模型配置、连接和工具版本，条件不一致时列出原因。

![版本对比，含两个修订的通过数、筛选器和逐案结论](docs/site/images/compare.png)

### 找出遗漏的场景

「覆盖分析」展示场景、输入和判分方式。下图里的能力清单有四项，三项关联了案例，还缺多行输入。

![评测集详情，能力覆盖 75%，按场景、输入和判分方式展示分布](docs/site/images/coverage.png)

<details>
<summary>如何维护能力清单</summary>

在评测集中添加可选文件 `evals/coverage.yaml`。每项能力关联一个或多个入口案例 ID，空列表表示还缺案例。

```yaml
capabilities:
  保留大小写: [label-basic]
  处理空文本: [label-empty]
  多语言: [label-chinese]
  多行输入: []
```

能力覆盖率按已关联案例的能力数除以清单总数计算。清单缺失或引用无效时显示「未量化」。场景识别和弱断言提示供人工复核。检查范围和示例见[案例审查指南](docs/CASE-REVIEW.md)。

</details>

<details>
<summary>查看评测记录和 Skill 库</summary>

**评测记录**区分执行状态和评测结论。任务通过率只统计有明确结论的评测，每个任务取当前执行。重跑保留历次记录，停止、技术异常和待确认均排除在通过率之外。

![评测记录中的有效评测、通过率、执行异常、筛选和任务列表](docs/site/images/history.png)

**Skill 库**展示版本、启用案例数、最近一次有效评测和时间。点击结论可打开报告。每次评测固定输入快照，后续编辑不会改写已有报告。

![Skill 库中的搜索、启用案例数和评测入口](docs/site/images/library.png)

</details>

## 部署与验证

| 使用场景 | 入口 |
| --- | --- |
| 另一台电脑执行评测 | [独立 Worker 安装与接入](docs/WORKER.md) · [配置与排障](docs/OPERATIONS.md) |
| 升级和迁移 | [配套备份](docs/OPERATIONS.md#配套备份) · [恢复到新环境](docs/OPERATIONS.md#恢复到新环境) |
| 查阅验证范围 | [自动检查](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-checks.yml) · [真实模型与 Docker 实测](docs/verification/local/pro-docker-e2e-2026-10-25.md) · [兼容记录](docs/COMPATIBILITY.md) |
| 参与开发 | [实现进度](docs/IMPLEMENTATION-STATUS.md) · [工程交接](docs/AGENT-HANDOFF.md) · [验收标准](docs/ACCEPTANCE-CRITERIA.md) |

当前固定使用 **skill-up 0.14.0** 和 **Codex CLI 0.162.1**。每次运行全部案例，每个案例可选规则、脚本或 Agent 语义裁判。实际模型身份缺少可信回执时，报告显示「未核实」。

macOS ARM64 的 Docker Desktop 已验证真实模型评测。Linux x86_64 CI 覆盖容器构建、启动和重启后的数据保留。原生 Linux 独立 Worker 的真实模型验收仍待完成。Podman 的沙箱兼容问题见[历史验证记录](docs/verification/local/README.md)。

<details>
<summary>本机开发、构建 Worker 和运行测试</summary>

以下命令在仓库的 `skill-eval/` 目录执行。

### 本机开发

准备 Python 3.11+（验证版本 3.12.12）、uv、Node.js 22.12+（验证版本 24.19.0）、PostgreSQL 17、Codex 0.162.1 与可用模型登录。

```bash
uv sync --locked --group dev
python3 deploy/install_tools.py
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run build
createdb skill_eval
export OSE_DATABASE_URL=postgresql://localhost/skill_eval
export OSE_DATA_DIR=data
uv run --locked uvicorn backend.api:app --host 127.0.0.1 --port 8765
```

另开终端，在同一项目目录启动 Worker。进入「系统配置」生成接入码，按终端提示粘贴。

```bash
uv run --locked python3 -m worker --skill-up .local/bin/skill-up
```

用 `--codex-home` 可指定独立的 Codex 登录目录。详细参数见[配置与排障](docs/OPERATIONS.md)。

### 构建独立 Worker

安装包的目标平台为 Linux x86_64 与 macOS arm64。macOS 安装已验证，Linux 原生安装待验收。

```bash
python3 deploy/build_worker.py
```

从 `.local/dist/` 取得对应平台的版本化 ZIP 和 SHA256，校验并解压后执行：

```bash
python3 deploy/install_worker.py --directory "$HOME/.local/share/skill-eval/app-0.1.0"
"$HOME/.local/share/skill-eval/app-0.1.0/start-worker"
```

安装目录需要是新目录，安装依赖需要联网。前提为 Python 3.11+、可用 venv/pip、Codex 0.162.1 和模型登录。需要私有 Codex 时增加 `--install-codex`（另需 Node.js 22+ 与 npm）。安装到应用私有目录，保留系统版本。首次启动输入一个接入码，以后自动重连。

### 运行测试

```bash
createdb skill_eval_test
export OSE_TEST_DATABASE_URL=postgresql://localhost/skill_eval_test
uv run --locked python3 -m pytest -q
uv run --locked ruff check backend worker tests deploy
npm --prefix frontend test
npm --prefix frontend run build
```

真实模型检查需单独运行 `tests/real_smoke.py`，会调用模型。普通测试使用隔离数据库和模拟回执。

</details>

<details>
<summary>设计与历史记录</summary>

- [产品与技术方案](docs/PRODUCT-AND-TECHNICAL-PLAN.md) · [开发计划](docs/DEVELOPMENT-PLAN.md) · [来源清单](docs/SOURCE-INVENTORY.md)
- [候选发布范围](docs/RELEASE-CANDIDATE.md) · [候选包补验](docs/verification/local/release-candidate-2026-11-03.md) · [运行快照实测](docs/verification/local/browser-boundaries-2026-10-28.md)
- [历次验证记录](docs/verification/local/README.md) · [早期开发与平台验收说明](https://github.com/Songhonglei/luma-skill/blob/2ca29408a1c1cc95f3e1d0a197ae948e6771e385/skill-eval/README.md)

</details>

原创代码采用 [MIT 许可](LICENSE)。[第三方许可](THIRD-PARTY-NOTICES.md) · [Luma Skill 合集](../README.md) · [Skill Hub](../skill-hub/README.md)
