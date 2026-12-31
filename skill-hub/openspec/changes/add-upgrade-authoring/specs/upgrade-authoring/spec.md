## ADDED Requirements

### Requirement: Confirm selected installations
The client SHALL bind a preview selection to its registry, target, baseline and release.

#### Scenario: Conflict or stale release
- **WHEN** the user selects clean rows beside conflicting rows
- **THEN** only confirmed matching installations may change
- **AND** modified or unverifiable installations retain their files and inventory

### Requirement: Recover and validate drafts
Draft revisions SHALL remain accessible to authorized authors and restoration SHALL preserve the original.

#### Scenario: New content
- **WHEN** a file changes after validation
- **THEN** the changed draft cannot export until a new successful validation
- **AND** local Markdown references provide actionable diagnostics with a file and line
