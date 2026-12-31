## ADDED Requirements

### Requirement: Version discussions
Feedback SHALL be attached to one published version. Participants can follow replies and authorized transitions.

#### Scenario: Access changes
- **WHEN** access or ownership changes
- **THEN** the next request checks the current skill, version and membership, and the new owner handles existing issues

### Requirement: Separate search analytics
Site search reporting SHALL be limited to SKILL_ADMIN and SUPER_ADMIN.

#### Scenario: Namespace manager
- **WHEN** a namespace administrator requests search reports
- **THEN** neither search data nor configuration is available, including via direct API

### Requirement: Reporting
Metrics SHALL distinguish downloads from client-confirmed installations.

#### Scenario: Missing receipts
- **WHEN** no authorized installation receipts exist
- **THEN** the UI indicates missing data rather than an execution or failure count
