CREATE TABLE namespace_ownership_transfer (
    id BIGSERIAL PRIMARY KEY,
    namespace_id BIGINT NOT NULL,
    namespace_slug VARCHAR(128) NOT NULL,
    namespace_name VARCHAR(200) NOT NULL,
    owner_id VARCHAR(128) NOT NULL,
    recipient_id VARCHAR(128) NOT NULL,
    status VARCHAR(24) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    decided_at TIMESTAMPTZ,
    CHECK (owner_id <> recipient_id),
    CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED'))
);

CREATE UNIQUE INDEX idx_namespace_ownership_transfer_pending
    ON namespace_ownership_transfer(namespace_id) WHERE status = 'PENDING';
CREATE INDEX idx_namespace_ownership_transfer_owner ON namespace_ownership_transfer(owner_id, id DESC);
CREATE INDEX idx_namespace_ownership_transfer_recipient ON namespace_ownership_transfer(recipient_id, id DESC);
