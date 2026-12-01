## ADDED Requirements

### Requirement: Single canonical skill on global publication

New approved promotions and the publish-global mode transition SHALL change the namespace of the original skill. The skill ID, owner, version IDs, packages and dependent ID references SHALL remain stable.

#### Scenario: Promotion approved

- **WHEN** a platform reviewer approves an eligible team skill
- **THEN** the original skill becomes global and the original coordinate resolves with its previous audience and current visibility checks

#### Scenario: Global slug already reserved

- **WHEN** the target slug is occupied
- **THEN** the request fails without changing ownership or namespace

#### Scenario: Team-only history

- **WHEN** a visitor requests a historical version that was not approved for global exposure
- **THEN** the system enforces the earlier audience

### Requirement: Legacy copy triage

The platform SHALL identify linked copies that require historical reconciliation, including collisions and in-flight work.

#### Scenario: Unresolved legacy group

- **WHEN** a historical copy cannot be reconciled safely
- **THEN** the group remains available under its established access rules until the conflict is addressed
