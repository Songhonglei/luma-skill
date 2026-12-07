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

## Switch modes

- After an upgrade, pending submissions keep their original rules. New submissions use the selected mode.
- Downgrades cancel pending applications, invitations, and distributions shown in the preview. Affected users can start a new request under the selected mode.
- When leaving Advanced mode for a single global space, retain the original records and pause their distribution, or publicly publish eligible versions to global. Check slug conflicts and affected suites. Existing global skills remain distributed.
- Publishing to global moves the existing skill and keeps its owner and versions. Earlier team-only versions retain their original space permissions. Resolve any legacy linked copy before transferring the skill.

Use **Console → Requests and Reviews → My Requests** to track your submissions and **Review Center** to process work or accept a skill or space transfer. See [Reviews and transfers](./review.html).
