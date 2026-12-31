CREATE TABLE skill_feedback (
    id BIGSERIAL PRIMARY KEY,
    skill_id BIGINT NOT NULL REFERENCES skill(id) ON DELETE CASCADE,
    version_id BIGINT NOT NULL REFERENCES skill_version(id) ON DELETE CASCADE,
    author_id VARCHAR(128) NOT NULL,
    kind VARCHAR(20) NOT NULL CHECK(kind IN ('BUG','SUGGESTION','DOCS','OTHER')),
    title VARCHAR(120) NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','WORKING','RESOLVED','CLOSED')),
    fixed_version_id BIGINT REFERENCES skill_version(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX feedback_skill_status ON skill_feedback(skill_id,status,updated_at DESC);
CREATE INDEX feedback_author ON skill_feedback(author_id,updated_at DESC);
CREATE INDEX feedback_version ON skill_feedback(version_id,updated_at DESC);
CREATE TABLE feedback_reply (
    id BIGSERIAL PRIMARY KEY,
    feedback_id BIGINT NOT NULL REFERENCES skill_feedback(id) ON DELETE CASCADE,
    actor_id VARCHAR(128) NOT NULL,
    action VARCHAR(16) NOT NULL,
    body TEXT NOT NULL,
    fixed_version_id BIGINT REFERENCES skill_version(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX feedback_reply_thread ON feedback_reply(feedback_id,id);
CREATE TABLE feedback_support (
    feedback_id BIGINT NOT NULL REFERENCES skill_feedback(id) ON DELETE CASCADE,
    user_id VARCHAR(128) NOT NULL,
    PRIMARY KEY(feedback_id,user_id)
);

-- Event IDs identify operations, not people or devices. No free-text queries.
CREATE TABLE usage_event (
    event_id UUID PRIMARY KEY,
    event_time TIMESTAMPTZ NOT NULL DEFAULT now(),
    kind VARCHAR(16) NOT NULL,
    skill_id BIGINT NOT NULL DEFAULT 0,
    version_id BIGINT NOT NULL DEFAULT 0,
    source VARCHAR(20) NOT NULL DEFAULT '',
    term VARCHAR(64) NOT NULL DEFAULT '',
    empty_result BOOLEAN NOT NULL DEFAULT false,
    rolled BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX usage_event_pending ON usage_event(event_time) WHERE NOT rolled;
CREATE INDEX usage_event_expiry ON usage_event(event_time);
CREATE TABLE usage_hour (
    bucket TIMESTAMPTZ NOT NULL,
    kind VARCHAR(16) NOT NULL,
    skill_id BIGINT NOT NULL,
    version_id BIGINT NOT NULL,
    source VARCHAR(20) NOT NULL,
    term VARCHAR(64) NOT NULL,
    empty_result BOOLEAN NOT NULL,
    amount BIGINT NOT NULL,
    PRIMARY KEY(bucket,kind,skill_id,version_id,source,term,empty_result)
);
CREATE INDEX usage_hour_skill ON usage_hour(skill_id,bucket);
CREATE TABLE usage_settings (
    id INT PRIMARY KEY CHECK(id=1),
    terms_enabled BOOLEAN NOT NULL DEFAULT false,
    changed_by VARCHAR(128),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO usage_settings(id) VALUES (1);
CREATE VIEW usage_totals AS
    SELECT bucket,kind,skill_id,version_id,source,term,empty_result,amount FROM usage_hour
    UNION ALL
    SELECT event_time,kind,skill_id,version_id,source,term,empty_result,1::bigint FROM usage_event WHERE NOT rolled;
