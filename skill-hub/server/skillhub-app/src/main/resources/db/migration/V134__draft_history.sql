CREATE TABLE draft_revision (
    id BIGSERIAL PRIMARY KEY,
    draft_id BIGINT NOT NULL REFERENCES skill_draft(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    manifest JSONB NOT NULL,
    saved_at TIMESTAMPTZ NOT NULL,
    UNIQUE (draft_id, revision)
);
