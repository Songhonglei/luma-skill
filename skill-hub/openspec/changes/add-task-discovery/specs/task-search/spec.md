## ADDED Requirements

### Requirement: Explicit task search
Task discovery SHALL be opt-in. Keyword mode SHALL preserve its existing output and authorization behavior.

#### Scenario: Mixed Chinese and English task
- **WHEN** a caller submits a short task with the task flag
- **THEN** one request uses the configured registry, identity and limit
- **AND** only skills returned by installable search can appear, with their exact published versions and the matching terms present in the slug or summary

#### Scenario: Empty task
- **WHEN** no useful terms remain or the query exceeds eight distinct terms
- **THEN** the command fails with usage status without making a catalog request

#### Scenario: No authorized results
- **WHEN** the registry returns an empty list or refuses access
- **THEN** the CLI preserves the result or error and does not retry with a different identity

### Requirement: One search field with truthful mode labels

The Web client SHALL offer keyword search without requiring a mode choice. A site SHALL advertise semantic search only when retrieval can find relevant skills beyond literal keyword candidates.

#### Scenario: Precise lookup
- **WHEN** the input matches a visible and installable skill coordinate exactly
- **THEN** that skill ranks first without calling an external model

#### Scenario: Different wording
- **WHEN** semantic search is enabled and a user searches for “turn recordings into text”
- **THEN** an authorized “speech transcription” skill can be retrieved even if keyword retrieval missed it
- **AND** private or out-of-scope items do not affect results, evidence or counts

#### Scenario: Timeout or explicit keyword selection
- **WHEN** semantic retrieval times out
- **THEN** the interface identifies the fallback and preserves the keyword result, original input and filters
- **WHEN** a user selects keywords only or the site disables semantic retrieval
- **THEN** no semantic request is sent

#### Scenario: Withdrawn membership
- **WHEN** a user loses membership in a space
- **THEN** the next search excludes that space’s member-only results from rows, evidence and counts, even in the same authenticated session

#### Scenario: Published declarations
- **WHEN** a result includes an author example or compatibility statement
- **THEN** it is tied to the returned skill and published version and is not represented as an installation check
