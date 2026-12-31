-- PDFs move out of database rows into file storage (server/storage.ts). The database keeps metadata and a storage key.
-- Existing rows (with BLOBs) are parked in reports_legacy and moved by server/db.ts#finishStorageMigration at start-up.
ALTER TABLE reports RENAME TO reports_legacy;
DROP INDEX IF EXISTS idx_reports_user;

CREATE TABLE reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  analysis_id INTEGER REFERENCES analyses(id) ON DELETE SET NULL,
  title       TEXT    NOT NULL,
  filename    TEXT    NOT NULL,
  size_bytes  INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256      TEXT    NOT NULL,
  storage_key TEXT    NOT NULL UNIQUE,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_reports_user ON reports(user_id, created_at);
CREATE INDEX idx_reports_analysis ON reports(analysis_id);
