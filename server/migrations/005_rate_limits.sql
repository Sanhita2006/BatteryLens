-- Persistent rate-limit counters (survive restarts; shared by every process using this database file).
CREATE TABLE rate_limits (
  key      TEXT    PRIMARY KEY,
  n        INTEGER NOT NULL CHECK (n >= 0),
  reset_at INTEGER NOT NULL            -- epoch milliseconds
);
CREATE INDEX idx_rate_limits_reset ON rate_limits(reset_at);
