CREATE TABLE skill_ownership_transfer (
    id BIGSERIAL PRIMARY KEY,
    skill_id BIGINT NOT NULL,
    namespace_id BIGINT NOT NULL,
    namespace_slug VARCHAR(128) NOT NULL,
    skill_slug VARCHAR(100) NOT NULL,
    skill_name VARCHAR(200) NOT NULL,
    visibility VARCHAR(20) NOT NULL,
    requester_id VARCHAR(128) NOT NULL,
    original_owner_id VARCHAR(128) NOT NULL,
    recipient_id VARCHAR(128) NOT NULL,
    recovery BOOLEAN NOT NULL,
    recipient_visible BOOLEAN NOT NULL,
    reason VARCHAR(500),
    status VARCHAR(24) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    decided_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_skill_ownership_transfer_active ON skill_ownership_transfer(skill_id)
    WHERE status IN ('AWAITING_OWNER', 'AWAITING_RECIPIENT');
CREATE INDEX idx_skill_ownership_transfer_requester ON skill_ownership_transfer(requester_id, id DESC);
CREATE INDEX idx_skill_ownership_transfer_owner ON skill_ownership_transfer(original_owner_id, id DESC);
CREATE INDEX idx_skill_ownership_transfer_recipient ON skill_ownership_transfer(recipient_id, id DESC);
