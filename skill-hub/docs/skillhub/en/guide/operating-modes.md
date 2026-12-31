# Operating modes

[简体中文](../../guide/operating-modes.md) · **English**

Sign in as a super administrator and open **Administration → System Configuration → Operating Mode**. Preview the impact before confirming. A site without a selected mode follows its legacy rules.

| Mode | Spaces and members | Publish or update your public skill | Contribute to another public skill |
| --- | --- | --- | --- |
| Agile | One global space, joined when an account becomes active | Takes effect after security checks pass | The skill owner reviews the contribution |
| Standard | One global space, joined when an account becomes active | A platform administrator reviews it | The owner approves, then a platform administrator reviews |
| Advanced | Multiple spaces with membership reviewed by a space owner or administrator | A space administrator reviews team skills. A platform administrator reviews global skills | The owner approves, then reviewers for the skill's space decide |

Publication defaults to public. Authors can choose private visibility, which takes effect without manual review. Authorized administrators retain operational access. In Advanced mode, shared skills can be visible globally or to members of their space.

## Account activation

Use **Sign-in and Review → Member Account Activation** for new local email-and-password accounts. Choose immediate activation on registration, or activation by administrator invitation or review. External sign-in follows the selected provider's access policy.

### Bulk invitations and disable preview (v1.7.0)

User administrators and super administrators can open **Administration → Users → Bulk invite**. Paste one email address per line or import a single-column CSV with an optional `email` header. Each batch accepts up to 100 addresses and each file up to 64 KB.

1. Preview the list. Invalid or duplicate addresses, existing accounts (including pending and disabled accounts), and active invitations are skipped.
2. Create the links, then copy and share each one privately. No email is sent automatically. Each link works once for its matching address and expires after 24 hours. Links disappear when you close the dialog and are excluded from exports.
3. Retry failed rows only. Resubmitting the list preserves active links. To replace a lost link, use **Invite member** for that address. This invalidates the previous link.

A batch creates up to 100 links. By default, a valid link matching the email address allows five attempts per five minutes independently of other links. Self-registration, wrong addresses, expired links and replays share the anonymous limit of five per IP. Registration checks have a separate ceiling of 200 per IP per five minutes. After HTTP 429, wait as indicated before retrying with an unused, valid link. Registration signs you in. The separate password login endpoint allows 10 anonymous requests per IP per minute by default.

Before disabling an account, check its counts of owned skills, team spaces led, pending reviews, and active transfers. If the summary is unavailable, retry or explicitly skip the preview in an emergency. Disabling blocks access and preserves ownership. Arrange transfers separately.

### Default teams (v1.7.0)

In Advanced mode, a super administrator can select an active team under **Administration → Spaces** and open **Default team**. Each team is opt-in. Check that all new users should have access to member-only content before enabling it.

- Newly activated accounts join as members without automatic publishing privileges. Re-enabling a disabled account does not add it again. Agile and Standard modes suspend automatic team enrollment.
- Use **Add existing accounts** to preview and confirm a backfill. It skips existing members, pending or disabled accounts, open join requests, and system users. Refresh the preview if the scope changes.
- Turning the setting off removes only ordinary memberships created by the rule. Manual members, administrators, owners and members given separate privileges are retained. Skill ownership stays unchanged.

### Offboarding (v1.7.0)

1. Use [regular transfers](./review.md) for active owners. For a departing user, disable the account under **Administration → Users**. A super administrator can then select **Handover**.
2. Select up to 50 skills or spaces on the current page. Choose another active user and enter an audit reason. Team assets require a recipient who already belongs to that team. Submit separate batches for different recipients. Single-space modes exclude team assets.
3. Check each result. Resolve any pending scans, reviews or distribution tasks first. Track or cancel requests under **My Requests**. The recipient accepts or declines each in **Review Center**.
4. Requests expire after seven days. Acceptance rechecks the disabled account, requester permissions, recipient and resource. Declined, cancelled or expired items can be reassigned. Skill coordinates, versions and visibility are preserved. The former space owner becomes an administrator and remains disabled. Review those roles before reactivating the account.

**Active owners** — An owner or a super administrator can request a space transfer. Only acceptance in the Review Center changes roles. An administrator cannot nominate themselves. The requester can withdraw the request in My requests. Only one request may be active per space.

### Disabling accounts and following up

User administrators see counts. Super administrators can expand the list of resources and pending work before disabling an account and follow links to authorized review details. Ownership stays with the disabled account until acceptance.

Under **Administration → Alerts**, inactive owners are counted by non-archived skill or team space. An overdue handover is the latest expired offboarding request on a resource still held by that disabled owner. The counts can overlap. Super administrators can reassign from the alert. Reassignment clears the overdue alert and acceptance clears the inactive owner alert. Refresh manually or leave the page visible for five minutes.

### Release notes and reviews

Add up to 2,000 characters in the publish form or run `skillhub publish ./my-skill --changelog "Reconfigure the path after upgrading"`. When the previous published version has matching visibility and no historical space restriction, the server appends file changes by path and SHA-256 (`+` added, `~` changed, `-` removed). Review details and the version list show the notes for that exact version.

Group the review queue by user submission or GitHub sync and filter skill versions by latest scan before pagination. Approval still rechecks permissions, status and scan results for each item in a batch of up to 50.

## Switch modes

- After an upgrade, pending submissions keep their original rules. New submissions use the selected mode.
- Downgrades cancel pending applications, invitations, and distributions shown in the preview. Affected users can start a new request under the selected mode.
- When leaving Advanced mode for a single global space, retain the original records and pause their distribution, or publicly publish eligible versions to global. Check slug conflicts and affected suites. Existing global skills remain distributed.
- Publishing to global moves the existing skill and keeps its owner and versions. Earlier team-only versions retain their original space permissions. Resolve any legacy linked copy before transferring the skill.

Use **Console → Requests and Reviews → My Requests** to track your submissions and **Review Center** to process work or accept a skill or space transfer. See [Reviews and transfers](./review.html).
