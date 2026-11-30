CREATE TABLE local_account_invitation (
    email VARCHAR(254) PRIMARY KEY,
    token_hash CHAR(64) NOT NULL UNIQUE,
    invited_by VARCHAR(128) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);
