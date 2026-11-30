CREATE TABLE registry_operating_mode (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    mode VARCHAR(16) CHECK (mode IN ('AGILE', 'STANDARD', 'ADVANCED')),
    revision BIGINT NOT NULL DEFAULT 0,
    changed_at TIMESTAMPTZ,
    changed_by VARCHAR(128)
);

INSERT INTO registry_operating_mode (id, mode)
SELECT 1, CASE WHEN NOT EXISTS (SELECT 1 FROM user_account WHERE NOT system_account)
                  AND NOT EXISTS (SELECT 1 FROM skill)
               THEN 'STANDARD' END;

ALTER TABLE review_task
    ADD COLUMN registry_mode VARCHAR(16),
    ADD COLUMN contribution_base_version_id BIGINT,
    ADD COLUMN contribution_owner_id VARCHAR(128),
    ADD COLUMN contribution_owner_approved_at TIMESTAMPTZ;

CREATE INDEX idx_review_task_contribution_owner
    ON review_task (contribution_owner_id) WHERE status = 'PENDING';

CREATE TABLE registry_namespace_join_request (
    id BIGSERIAL PRIMARY KEY,
    namespace_id BIGINT NOT NULL REFERENCES namespace(id) ON DELETE CASCADE,
    applicant_id VARCHAR(128) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at TIMESTAMPTZ,
    decided_by VARCHAR(128)
);

CREATE UNIQUE INDEX idx_registry_namespace_join_pending
    ON registry_namespace_join_request (namespace_id, applicant_id) WHERE status = 'PENDING';
