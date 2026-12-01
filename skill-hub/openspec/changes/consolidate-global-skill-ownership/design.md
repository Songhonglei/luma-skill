# Design

Keep the original skill and version IDs. Record the original namespace and visibility as a read alias on the skill. Reserve the alias against new skills using the existing coordinate lock. Authorize by both the legacy audience and current skill visibility when using the alias.

The operational switch and the promotion approval use the same transactional move. The selected version must be the current published download. The application checks for competing work while holding the skill lock and checks target slug uniqueness with the existing database guard.

Historical versions that predate the move retain their access bounds. Legacy copies need conflict inventory and reconciliation before their linkage is removed. Existing approval and audit records retain their original identifiers.
