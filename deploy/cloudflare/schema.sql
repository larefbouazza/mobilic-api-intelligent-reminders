CREATE TABLE IF NOT EXISTS demo_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('ready','working','paused','ended','off')),
  kind TEXT CHECK(kind IN ('mission','tour') OR kind IS NULL),
  version INTEGER NOT NULL DEFAULT 0 CHECK(version BETWEEN 0 AND 12),
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS demo_sessions_expiry ON demo_sessions(expires_at);
