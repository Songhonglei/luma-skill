# Find and install skills

[简体中文](../../guide/skill-discovery.md) · **English**

Find a skill in an existing registry, inspect an available version, then install it for your Agent. Search results, Web details, and local installation are separate stages: seeing a card does not mean the skill is installed.

## Before you start

Public (`PUBLIC`) skills can be browsed anonymously. Searching namespace-only (`NAMESPACE_ONLY`) skills requires sign-in to the correct instance and the relevant membership. Ordinary marketplace search excludes private (`PRIVATE`) skills; owners manage them in My Skills instead of repeatedly changing search terms. See the [full-text query implementation](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/server/skillhub-search/src/main/java/com/iflytek/skillhub/search/postgres/PostgresFullTextQueryService.java). See [Quick Start](../quickstart.md) for CLI and Agent setup. Paths below are relative to your deployment, not a fixed development port.

## Search in the Web UI

In v1.7.0 the Web UI displays a skill as `pdf-reader@global`. For exact search and CLI commands, use the full coordinate `@global/pdf-reader` from the copy button on the skill page.

1. Enter a name, keyword, or exact coordinate such as `@global/pdf-reader`. An exact coordinate limits results to that skill. In advanced mode, enter `@team pdf` on the marketplace to restrict the search to a real space.
2. Describe the task, for example “turn recordings into text”. Automatic search extracts keywords and uses site aliases. When enabled, semantic search also finds public skills by purpose. Space-only skills remain searchable by keywords.
3. Select **Keywords only** to skip aliases and model calls. The input stays intact. A timeout shows a notice and keeps keyword results.
4. Select a label to filter, or select it again to clear it. Sort by relevance, downloads or latest. Check the version, files and dependencies on the detail page. Examples and requirements come from the author.
5. The URL preserves the query, space, label, sort and keyword override. Enter up to 240 characters. Keep credentials and confidential information out of searches.

When enabled, the site sends public skill names, summaries and task descriptions to its configured model service. The site covers any costs. Follow team data policies even for a locally hosted model.

## Search only your stars

Enable the starred-only filter after signing in; anonymous users are directed to login. This mode matches names, summaries, namespaces and slugs within fetched starred skills rather than running the ordinary full-text search. It supports namespace filtering and download sorting; relevance and newest both sort by update time. The current starred branch does not apply label filtering: turn it off before searching by label.

`/dashboard/stars` provides paginated browsing. See [Stars, ratings and notifications](./social.md).

## Decide what to install

Read the instructions and check required scripts, tools and services. Install with `@namespace/slug`; a display-name change does not change this coordinate.

A related-Suite badge means the skill belongs to a Suite visible to you. Details distinguish entry and ordinary members and show companion skills. One skill can belong to multiple Suites. Use the [Suite guide](./skill-suites.md) for the collection, or install the skill independently.

## Install and verify with the CLI

Replace the example coordinate with a real search result. Keep the default registry and your private instance distinct.

```bash
skillhub search pdf
# Run from the target project root
skillhub install @team/example-skill --scope project --agent codex
skillhub list --agent codex
# Pin a specific release when needed
skillhub install @team/example-skill --version 1.0.0 --scope project --agent codex
```

Ordinary CLI search returns Skills, not Suites. It does not expose all Web filters; check `skillhub help search`. Add `--registry https://skillhub.example.com` for a self-hosted instance.

Check the reported destination and its `SKILL.md`, let your Agent discover the skill, then provide a task. Downloading a ZIP only obtains files; it does not place them in an Agent directory. See [CLI reference](./cli.md) for upgrades, conflicts and removal.

## Troubleshooting

| Symptom | Check and action |
| --- | --- |
| No results | Clear label, namespace and starred-only filters; try a shorter keyword and verify the registry |
| A colleague can see it | Verify identity and namespace permissions; PRIVATE is not shared with every member |
| A new submission is missing | Check its scan/review state in My Skills; accepted is not published, and indexing may lag |
| Visible card, failed download | Reopen details and check the version, permissions and current resource state; retain the error and requestId |
| Agent does not discover the installation | Check project root, scope, agent and SKILL.md against CLI output; reload using the Agent's mechanism |

Search rank is not a safety or quality certification. Read instructions and scan results before choosing.

## Search API boundaries

```text
GET /api/web/skills?q=pdf&namespace=team&label=data-processing&sort=downloads&page=0&size=20
```

`q`, `namespace` and `label` are optional. The API accepts repeated labels, while the Web selector is single-select. Sort values are `relevance`, `downloads` and `newest`; pages start at zero. API pages default to 20 items; the Web page uses 12. Results include `items`, `total`, `page` and `size`, filtered for the current identity. Consult the instance OpenAPI for the response envelope.

## Visual walkthrough

![Search filters and result-card details](/diagrams/skill-discovery-concept-en.svg)

![Search results for notes in the English skill library](/screenshots/en/skill-discovery-search.png)

![Search, matching, and sorting](/diagrams/skill-discovery-flow-en.svg)
