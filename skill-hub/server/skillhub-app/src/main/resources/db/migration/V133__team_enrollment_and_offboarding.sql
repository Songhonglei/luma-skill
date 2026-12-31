ALTER TABLE namespace ADD COLUMN default_team BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE namespace_member ADD COLUMN default_enrolled BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX idx_default_team ON namespace(id) WHERE default_team;
CREATE INDEX idx_enrolled_team ON namespace_member(namespace_id) WHERE default_enrolled;

ALTER TABLE namespace_ownership_transfer
    ADD COLUMN requester_id VARCHAR(128),
    ADD COLUMN reason VARCHAR(500);
ALTER TABLE skill_ownership_transfer ADD COLUMN offboarding BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX idx_skill_owner_handover ON skill(owner_id, id);
