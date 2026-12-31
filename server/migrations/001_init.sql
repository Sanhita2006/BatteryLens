-- BatteryLens account system: initial schema.
-- Every user-owned table carries user_id and every query in server/accountApi.ts filters on it.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,                  -- Argon2id PHC string; the plain password is never stored
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE sessions (
  id          TEXT    PRIMARY KEY,                 -- SHA-256 of the random cookie token (the token itself is never stored)
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at  TEXT    NOT NULL,
  last_seen   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  user_agent  TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE password_resets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT    NOT NULL UNIQUE,             -- SHA-256 of the emailed token
  expires_at  TEXT    NOT NULL,
  used_at     TEXT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_resets_user ON password_resets(user_id);

CREATE TABLE vehicles (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  model       TEXT    NOT NULL,
  year        INTEGER NOT NULL,
  battery_kwh REAL    NOT NULL,
  chemistry   TEXT,                                -- 'NCA/LCO' | 'NMC' | 'LFP' | NULL
  odometer_km REAL,
  notes       TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_vehicles_user ON vehicles(user_id);

CREATE TABLE analyses (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id          INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  title               TEXT    NOT NULL,
  inputs_json         TEXT    NOT NULL,
  known_json          TEXT    NOT NULL,
  conditions_json     TEXT    NOT NULL,
  soh_pct             REAL    NOT NULL,
  soh_low_pct         REAL    NOT NULL,
  soh_high_pct        REAL    NOT NULL,
  range_km            REAL    NOT NULL,
  range_low_km        REAL    NOT NULL,
  range_high_km       REAL    NOT NULL,
  dashboard_claimed_km REAL,
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_analyses_user ON analyses(user_id, created_at);

CREATE TABLE reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  analysis_id INTEGER REFERENCES analyses(id) ON DELETE SET NULL,
  title       TEXT    NOT NULL,
  filename    TEXT    NOT NULL,
  size_bytes  INTEGER NOT NULL,
  pdf         BLOB    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_reports_user ON reports(user_id, created_at);

CREATE TABLE listings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  url          TEXT    NOT NULL DEFAULT '',
  price        TEXT    NOT NULL DEFAULT '',
  notes        TEXT    NOT NULL DEFAULT '',
  listing_text TEXT    NOT NULL DEFAULT '',
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_listings_user ON listings(user_id, created_at);
