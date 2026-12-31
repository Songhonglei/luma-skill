# Luma Skill Hub delivery roadmap

[简体中文](10-delivery-roadmap.md) · **English**

## Current delivery

### v1.7.0

[Download the release](https://github.com/Songhonglei/luma-skill/releases/tag/v1.7.0) with CLI 0.4.0. The release includes the stability and operations milestones below. [Python 0.2.0](https://pypi.org/project/luma-skill-hub-client/0.2.0/) adds optional search modes and release notes.

**Upgrading from v1.5.5.** Pause writes and back up PostgreSQL, skill storage and configuration together. V133–V135 add team enrollment and handover records, draft history, feedback and usage data. Check permissions, transfers and a historical ZIP after migration. To roll back, restore the matching backup and previous images together. Semantic search, popular term collection and CLI installation reporting are opt-in.

### Previous release evidence

- **Fixed release.** [v1.5.5](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.5) includes a lightweight installer, complete offline bundles for `x86_64` and `arm64`, the matching CLI `0.3.4`, and checksums. All four archives were downloaded anonymously and verified with SHA-256. See [Fixed-version installation](fixed-release-en.md).
- **Offline install and restore.** Pre-release bundles were tested on Tencent Cloud Linux x86_64 and native ARM64 Linux. Tests covered offline Docker Compose installation and resume as well as single-node K3s backup with writes paused and restore to fresh volumes. The published v1.5.5 bundle also passed Docker Compose and K3s startup checks on native ARM64. See [Delivery and verification](skillhub/en/guide/delivery-evidence.md).
- **Operations and review.** Agile, Standard, and Advanced modes support impact previews before switching, skill contributions, member access requests, and transfers of skills and space ownership. Exception alerts show details and contacts, with a five-minute refresh while the page is visible. Primary workflows were tested in isolated environments. See [Operating modes](skillhub/en/guide/operating-modes.md).
- **Ownership and versions.** Publishing a skill globally preserves the skill and version IDs. Old coordinates and historical team versions retain their access rules. Operators can inventory legacy copies and consolidate copies that match the content and reference requirements. See [Global skill ownership (Chinese)](global-skill-ownership.md).
- **Install and connect.** The website provides a local Docker installer and an Agent setup prompt. Luma CLI saves the instance URL. DSH requires an instance URL. The Python client is available on [PyPI](https://pypi.org/project/luma-skill-hub-client/). See [Client setup and acceptance](client-acceptance-en.md).
- **Pilot evidence.** Isolated tests covered scanning, publication review, historical ZIP readback, migration failure rollback, and publication after recovery. Test OIDC and QQ SMTP email delivery passed. The enterprise identity provider, business email, target clients, and recovery time remain to be tested in the pilot environment. See [Pilot guide](luma-pilot-delivery-en.md).
- **Historical fixed-release testing.** An independent Linux arm64 environment verified anonymous v1.5.2 artifacts, login, and two published skill versions. Pull failures and port conflicts could be resumed from the original directory. CLI `0.3.3` installed the historical version with files matching the ZIP. The cold install initially hit a Docker Hub network failure and resumed successfully after access was restored. See [Fixed-version installation](fixed-release-en.md).
- **Historical amd64 testing.** v1.5.3 passed Compose deployment, resume after port conflicts and pull failures, readback of two versions, and file comparison for a historical version installed by CLI `0.3.4` in an isolated Tencent Cloud Linux amd64 environment. The first uncached pull hit a GHCR network failure and resumed successfully from the original directory when access returned. See [Fixed-version installation](fixed-release-en.md).
- **Client verification.** Luma CLI reused a saved instance in a new process and installed an exact version. DSH host Web `0.2.1-rc.3` and plugin `0.6.4` built from Luma source passed saved settings, restart, and versioned installation checks. ClawHub `0.23.3` passed the current-version flow. Use Luma CLI for historical versions. See [Client setup and acceptance](client-acceptance-en.md).
- **Python client.** [PyPI 0.1.2](https://pypi.org/project/luma-skill-hub-client/0.1.2/) fixes HTTP 403 after checking identity and submitting on the same client, keeps the instance URL fixed per client, preserves errors for exact versions, and replaces destination files after downloads complete. The tested artifacts passed submission, historical version, and credential isolation checks against two isolated instances. Public artifact checksums match the tested artifacts.

## Stability fixes included in v1.7.0

See [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases) for published artifacts. These changes adapt individual fixes to Luma v1.5.5.

| Source | Change | Acceptance checks |
| --- | --- | --- |
| [#1255](https://github.com/iflytek/skillhub/pull/1255) · [#1271](https://github.com/iflytek/skillhub/pull/1271) | CLI 0.4.0 checks directory boundaries and installed files | Relative and absolute filters return the same items and exclude sibling directories with a common prefix. Verify legacy metadata, external inventory, hidden file edits, missing entries, and unavailable evidence. |
| [#1275](https://github.com/iflytek/skillhub/pull/1275) | Correct Copilot, OpenCode, and Windsurf locations | Check user and project paths separately. Show migration guidance for older records and retain local edits. |
| [#1186](https://github.com/iflytek/skillhub/pull/1186) | Validate new version strings and correct ClawHub responses | Authorized callers receive 501 for unsupported delete and restore operations. A clean verdict requires a published version and successful active scans. Historical versions remain readable. |
| [#1159](https://github.com/iflytek/skillhub/pull/1159) | Recover Redis consumer groups, back off repeated failures, and show scan timeouts | Process queued and new work after recovery. Count time from the current attempt, reset on retry, and clear on completion. |
| Luma regression tests | Use database time for GitHub retries and immediately available work | When the application clock runs ahead, newly queued work can be claimed, old acquisitions cannot count as retries, and resume retains the checkpoint. |

Review each upstream PR for prerequisites, migrations, permissions, and tests. Preserve Luma's single global skill identity, recipient-confirmed space transfers, three operating modes, and self-hosted entry points. Upstream V127–V132 already overlap with Luma migration numbers. Plan new migrations independently. Before publishing, verify the matching Server, Web, and CLI builds with existing accounts, permissions, historical ZIPs, and a new publication.

## Enterprise operations included in v1.7.0

This release includes bulk invitations, disable previews, default teams and offboarding. A super administrator can request a handover of skills and team spaces owned by a disabled user. Recipients must accept. See the [operating guide](./skillhub/en/guide/operating-modes.md).

**Current verification.** Local Compose tests cover invitations, default enrollment and removal, and recipient confirmation for active owners and offboarding. Valid invitations have independent quotas. Super administrators can inspect pending work before disabling an account and track inactive owners and overdue handovers. Release notes, scan filters and source grouping are available. Validate upgrades and recovery with matching release artifacts in the target environment.

| Entry point | Scope | Acceptance checks |
| --- | --- | --- |
| Administration → Users | Paste email addresses or import CSV. Preview new, existing, duplicate, invalid, and pending accounts. Apply the site's activation rule and reuse bulk space membership. | Replaying a list creates no duplicate invitations or grants. Report each result, retry failed rows, and omit invitation credentials from exports. |
| Space → Members | In Advanced mode, optionally enroll newly activated accounts in selected teams. Default to off and grant only member access. Preview and confirm backfills. | Agile and Standard automatically enroll accounts only in the global space. Removing a rule revokes only grants from that rule. Keep manual memberships and admin roles. |
| Users → Disable and hand over | Show skills, owned spaces, and pending work before disabling an account. Allow immediate suspension and later assignment in batches. Restrict private skill details to authorized users. | Block access immediately. Finish pending work before transferring a skill. Allow reassignment after rejection, expiry, or eligibility changes. Preserve versions, coordinates, permissions, and audit history. |
| Space administration → Recover ownership | Keep the normal two-party flow for active owners. If an owner is unavailable, a super administrator records a reason and nominates an active member who must accept. | Allow one pending transfer per space. Recheck both parties at acceptance. Preserve ownership on failure. Record actor, reason, and outcome. |
| Publish update → Versions | Share release notes between the Web UI and CLI. List added, changed, and removed files. Let authors explain impact and upgrade steps. | Reviewers can inspect the base version and diff. Bind notes to the exact version, support empty historical notes, and honor pending-content visibility. |
| Review Center → Batch review | Filter by the latest scan result and group by source. Reuse the existing 50-item preflight and per-item results. | Apply authorization and current-round filters before counting or paging. Explain changed results, inaccessible items, and ineligible actions. Retrying must not duplicate decisions. |
| Administration → Alerts | Add unavailable owners and overdue handovers to the four current categories. Show the responsible person, affected object, and action. | Counts match the details. Manual refresh reflects resolution immediately. Refresh every five minutes while visible. Recheck access on drill-down. |

### Enterprise pilot

Use an actual team to test existing sign-in, mail, and Agent integrations. Restore an independent instance from the enterprise registry, database, storage, and backups. Measure time from pausing writes to resuming service. Verify original access rules, review records, and historical checksums, then publish and download a new version. Compare onboarding time, manual interventions, the fraction of reviews older than one day, and handover completion against a baseline.

## v1.7.0 discovery and user experience

**CLI.** Keyword search remains available. The CLI option `skillhub search "Please summarize meeting notes" --task --json` extracts keywords locally, searches the configured instance once and returns the version and literal matches in the slug or summary.

**Web.** One search box accepts a skill name, keywords or a description of the task. Prioritize exact names and coordinates. When the site enables semantic search, combine it with keyword search for descriptions. Preserve filters and offer a “Keywords only” override. The first semantic index covers public skills only and is disabled by default. See the [search guide](skillhub/en/guide/skill-discovery.md).

This release includes target-specific CLI upgrades and Web draft history. See [CLI upgrades](skillhub/en/guide/cli.md) and [online authoring](skillhub/en/guide/skill-publish.md). Version feedback and usage reporting are available in the dashboard. See [Feedback and statistics](skillhub/en/guide/social.md).

| Scenario | Scope | Acceptance checks |
| --- | --- | --- |
| Keyword and semantic search | Prioritize names, coordinates and descriptions for keyword search. Retrieve relevant skills with different wording for semantic search, such as “turn recordings into text” matching “speech transcription”. Show eligible versions and evidence from published descriptions or examples. | Apply visibility and download checks first. Test paraphrases, exact matches, unrelated queries and space isolation on held-out tasks. Compare top-three hits, zero results and latency. Indicate fallback to keywords on timeout. |
| Install and update | Use local inventory and existing upgrade previews to show installed and available versions, notes, and edits. Confirm selected updates together. | Reproduce pinned installs. Isolate registries, directories, and Agents. Skip conflicting or unverifiable targets, support retry and recovery, and show only authorized client data on the Web. |
| Author and publish | Extend draft APIs with history, file diffs, restoration to a new revision, reference locations, and validation reruns. Offer optional release note generation. | Report file, line, and correction for each issue. Apply suggestions only on confirmation. Invalidate checks after edits and retain scanning and applicable reviews. |
| Version feedback | Add issue reporting, author replies, resolution, and reopening beside ratings. Send in-app updates. | Track the skill, version, and assignee. Recheck access after membership or permission changes. Keep abuse reports in their own workflow. |
| Usage reporting | Authors and space managers see distribution and unresolved issues in their scope. Site search analysis is limited to SKILL_ADMIN and SUPER_ADMIN. | Count downloads, installation, and execution separately. Indicate missing client data. Document sources, time windows, and deduplication. |

Model features default to off. Before activation, disclose the provider, data sent, and who pays. Follow the organization's data transfer and usage policies. Offline deployments retain keyword search, manual editing, file checks, and versioned installs.

## Later work

- Prioritize deeper integrations from pilot requirements. Evaluate LDAP/AD, SAML, CAS, SCIM, directory synchronization, group grants, and multi-replica recovery. Add one required integration at a time.
- Defer Java package, Maven coordinate, and Go module and import migrations pending a review of build, image, deployment compatibility, and rollback costs.
