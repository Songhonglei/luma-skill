# Luma Skill Eval

[简体中文](README.md) · **English**

[![Skill Eval CI](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-checks.yml/badge.svg?branch=main&event=push)](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-checks.yml?query=branch%3Amain)
[![MIT](https://img.shields.io/badge/License-MIT-1754D8)](LICENSE)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose%20v2-1671E8)](#quick-start)

A self-hosted workbench for evaluating agent skills. Upload a skill, maintain a reusable test suite and compare revisions case by case.

**[Project site](https://songhonglei.github.io/luma-skill/skill-eval/en/)** · [Quick start](#quick-start) · [Screenshots](#screenshots) · [Operations guide in Chinese](docs/OPERATIONS.md)

[![Example comparison showing two fixes and a new regression across five cases. Open the interactive example.](docs/site/images/banner-en.png)](https://songhonglei.github.io/luma-skill/skill-eval/en/)

The pass rate rose from **60% to 80%**, yet the new revision lost a line break. Choose **New failure** in the [interactive example](https://songhonglei.github.io/luma-skill/skill-eval/en/) to see which case regressed.

## Quick start

For single-admin self-hosting, use Docker Compose v2. Extract the digest-pinned Compose kit from [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases?q=skill-eval) and run `docker compose up -d --wait`. To build from source instead, install Git and allow access to GitHub, container registries, npm and PyPI.

```bash
git clone --depth 1 https://github.com/Songhonglei/luma-skill.git
cd luma-skill/skill-eval
docker compose up -d --build
```

Open the [local workbench](http://127.0.0.1:8765/) and set an administrator password. Sign in to Codex in the worker container from the same terminal.

```bash
docker compose exec -it worker codex login --device-auth
```

Under **系统配置** (Settings), select the worker connection, enter an available model name and save. The worker stores credentials in a dedicated volume. **Connection checks, case generation and evaluations call your model provider and may incur charges.** Run only trusted skills, scripts and attachments.

1. Choose **添加示例** in an empty Skills list or upload the [label-text directory](examples/label-text/).
2. Review the three bundled cases for letter case, Chinese punctuation and empty text. Choose **保存并启用** to save and activate the suite.
3. Select **评测** in Skills, confirm and open **评测记录 → 详情** for the response, individual assertions and original report.

For your own skill, upload a ZIP or folder containing `SKILL.md`. Import a suite with a single `evals/eval.yaml` entry point or an `evals.json` file. You can also generate a draft and review it before activation.

## Screenshots

The workbench UI is in Chinese. All screenshots use local example data.

### Read a report

Open a run to inspect the first failed case. Switch between the input and response with grading evidence below. Open the report in a separate window for a longer review.

![Case response and grading evidence](docs/site/images/report.png)

<details>
<summary>Checks and execution timeline</summary>

![Checks and timeline with links to the associated cases](docs/site/images/timeline.png)

</details>

### Compare revisions

Run a new revision against the same suite. Choose **版本对比** in the run details to isolate fixes and regressions. The workbench checks suite contents, case IDs, model settings, connection and tool versions. It explains mismatches and flags unverified model identities.

![The same five cases evaluated against two skill revisions](docs/site/images/compare.png)

### Check coverage

![Suite showing three of four declared capabilities covered and a missing multiline case](docs/site/images/coverage.png)

Add an optional `evals/coverage.yaml` file. Map each capability to case IDs. An empty list marks a gap. The example below covers three of four declared capabilities.

```yaml
capabilities:
  Letter case: [label-basic]
  Empty text: [label-empty]
  Multilingual text: [label-chinese]
  Multiline input: []
```

<details>
<summary>Run history and skill library</summary>

History counts only evaluations with a definite verdict, using the current attempt for each task. Retries retain earlier reports.

![History with pass rate, execution errors and evaluation filters](docs/site/images/history.png)

Upload new revisions and reuse an active suite. Each evaluation keeps its own input snapshot.

![Skill library with versions and active case counts](docs/site/images/library.png)

</details>

## Runtime and verification

The worker uses **skill-up 0.14.0** and **Codex CLI 0.162.1**. A run evaluates every case with one grader per case. Choose a rule, a script or an agent judge.

- [GitHub Actions](https://github.com/Songhonglei/luma-skill/actions/workflows/skill-eval-checks.yml) checks container builds, startup and persistence across restarts on Linux x86_64.
- [Real model checks](docs/verification/local/pro-docker-e2e-2026-10-25.md) cover Docker Desktop on macOS ARM64. Native standalone Linux worker validation with a real model remains pending.
- The [worker guide](docs/WORKER.md), [case review guide](docs/CASE-REVIEW.md) and [backup and restore instructions](docs/OPERATIONS.md#配套备份) are in Chinese.

Original application code is licensed under [MIT](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md) for bundled components.
