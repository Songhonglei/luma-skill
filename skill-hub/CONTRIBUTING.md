# Contributing to SkillHub

## Scope

SkillHub is a self-hosted registry for agent skills. Contributions should
preserve the existing architecture and product direction documented in
[`docs/`](./docs).

AI coding agents working in this repository should follow the rules in
[`AGENTS.md`](./AGENTS.md), which routes to the engineering conventions in
[`.trellis/spec/index.md`](./.trellis/spec/index.md). These documents can be read
without installing Trellis or any engineering Skill. Architecture and business
design remain in `docs/`; execution tools and task records remain local.

### Optional OpenSpec agent integration

OpenSpec owns the change lifecycle. For a managed change, use its original requirements,
design and tasks; read the applicable engineering topic bodies before implementation and
verification. Follow the [OpenSpec project procedure](.trellis/spec/workflow/openspec.md).
Verification reports findings; repair product code in apply rather than silently fixing it
during verify. Small edits do not require an OpenSpec change or a local Trellis task.

For Codex, the optional setup uses the installed OpenSpec 1.17.0 CLI to generate native
Skills including verify, with thin project reading instructions. It leaves the global
OpenSpec profile and hook trust unchanged:

```bash
npm install --global @fission-ai/openspec@1.17.0
python3 scripts/setup-agent-workflow.py          # preview
python3 scripts/setup-agent-workflow.py --apply
python3 scripts/setup-agent-workflow.py --check
```

Node.js >=22.12.0 is required by this OpenSpec version. The Python setup uses only the
standard library. Generated Skills and setup metadata stay local. Re-run setup/check after
updating upstream instruction files; it refuses to overwrite conflicting local edits and
backs up changed managed entries. Do not use a successful setup check as proof that the
Agent read all rules or implemented them correctly. The explicit-reading procedure works
without optional setup.

### Shared design resources

The [SkillHub design core](design-system/skillhub/README.md) ships with this repository under Apache-2.0, with third-party icon notices retained. Read the relevant theme, component contracts and design rules alongside the frontend engineering conventions. The reader defaults to this versioned core; no private library, editor plugin or local cache is required.

## Before You Start

- Read [`README.md`](./README.md) for local development commands.
- Check the relevant design docs before changing behavior.
- Open an issue for non-trivial changes before sending a large pull request.

## Development Setup

Prerequisites:

- Docker and Docker Compose
- Java 21
- For the web frontend: Node.js 22.13+ (22.x, default in `.nvmrc`) or 24.x, and the pnpm version declared in `web/package.json`. Other Node.js majors are not supported for frontend development (see #991).

Use `nvm install && nvm use` from the repository root, then enable Corepack (`corepack enable`). Frontend dependency installation enforces this Node.js range via `web/.npmrc`; The GitHub workflow uses the Node version pinned in `.nvmrc`. CLI and integration packages retain their own runtime requirements.

Start the local stack:

```bash
make dev-all
```

Useful commands:

```bash
make test
make typecheck-web
make build-web
make generate-api
./scripts/check-openapi-generated.sh
./scripts/smoke-test.sh
```

Stop the stack:

```bash
make dev-all-down
```

## Change Guidelines

- Keep changes focused. Avoid mixing refactors with behavior changes.
- Follow existing module boundaries across `server/`, `web/`, and `docs/`.
- Add or update tests when behavior changes.
- Update docs when APIs, auth flows, deployment, or operator workflows change.
- Regenerate and commit `web/src/api/generated/schema.d.ts` when backend OpenAPI
  contracts change.
- Prefer backward-compatible changes unless the issue explicitly allows a break.

## Pull Requests

Before opening a pull request, make sure:

- The branch is rebased or merged cleanly from the target branch.
- Relevant backend tests pass.
- Frontend checks follow the [change-impact matrix](.trellis/spec/testing/index.md).
  Changes limited to existing translation display text use its narrow exception;
  frontend behavior or tooling changes require the applicable typecheck/build checks.
  This does not waive required CI checks or failures in relevant existing tests.
- `make generate-api` or `./scripts/check-openapi-generated.sh` has been run when
  backend API contracts changed.
- Smoke coverage is updated when operator-facing workflows change.
- The pull request description explains motivation, scope, and rollout impact.
- Sign off each commit as described below.

## Commit Style

Conventional-style subjects are preferred, for example:

- `feat(auth): add local account login`
- `fix(ops): align smoke test with csrf flow`
- `docs(deploy): clarify runtime image usage`

## Sign-off and CLA

Use `git commit -s` to add your sign-off under the
[Developer Certificate of Origin](https://developercertificate.org/).

## GitHub checks

[Skill Hub Pages](../.github/workflows/skill-hub-pages.yml) builds the docs and
checks the Chinese and English landing pages for Markdown and site changes.
[Skill Hub checks](../.github/workflows/skill-hub-checks.yml) runs the full CI
suite for application code, the installation script, and build or shared
configuration. Changes that match both workflows run both. Pages deployment
is triggered manually from `main`.

## Reporting Security Issues

Do not open public issues for suspected security vulnerabilities.

Report security issues to the maintainers through an established private contact.
For a self-hosted instance, use the operator’s security process.

## Flyway migrations

Check the latest migrations on `main` before assigning a version and again
before merging. The Skill Hub workflow builds an isolated installation and
verifies upgrade and restoration from the preceding schema.
