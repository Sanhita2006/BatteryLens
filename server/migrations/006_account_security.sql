-- Email verification, TOTP two-factor authentication with recovery codes.
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE users ADD COLUMN mfa_secret_enc    TEXT;                         -- AES-256-GCM, key from APP_SECRET (never stored here)
ALTER TABLE users ADD COLUMN mfa_enabled       INTEGER NOT NULL DEFAULT 0 CHECK (mfa_enabled IN (0, 1));
ALTER TABLE users ADD COLUMN mfa_last_step     INTEGER;                      -- last accepted TOTP time step (replay protection)
-- Accounts that existed before this migration keep working: they are treated as verified.
UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL;

CREATE TABLE email_verifications (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,                                         -- SHA-256 of the emailed token
  expires_at TEXT    NOT NULL,
  used_at    TEXT,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_email_verifications_user ON email_verifications(user_id);

CREATE TABLE mfa_recovery_codes (
  id        INTEGER PRIMARY KEY,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT    NOT NULL,                                                 -- HMAC-SHA256 keyed from APP_SECRET
  used_at   TEXT,
  UNIQUE (user_id, code_hash)
);

-- A password-correct login for an MFA account yields a short-lived challenge instead of a session.
CREATE TABLE mfa_challenges (
  id         TEXT    PRIMARY KEY,                                             -- SHA-256 of the challenge token
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT    NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0)
);
CREATE INDEX idx_mfa_challenges_user ON mfa_challenges(user_id);
