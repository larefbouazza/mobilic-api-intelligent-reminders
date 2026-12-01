CREATE TABLE IF NOT EXISTS tp_teams (
 id TEXT PRIMARY KEY NOT NULL,
 manager_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tp_teams_expiry ON tp_teams(expires_at);
CREATE TABLE IF NOT EXISTS tp_invites (
 id TEXT PRIMARY KEY NOT NULL,
 team_id TEXT NOT NULL REFERENCES tp_teams(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1))
);
CREATE INDEX IF NOT EXISTS tp_invites_team ON tp_invites(team_id);
CREATE TABLE IF NOT EXISTS tp_members (
 id TEXT PRIMARY KEY NOT NULL,
 team_id TEXT NOT NULL REFERENCES tp_teams(id) ON DELETE CASCADE,
 invite_id TEXT NOT NULL UNIQUE REFERENCES tp_invites(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 state TEXT NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','working','paused','ended','off')),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version BETWEEN 0 AND 24),
 history TEXT NOT NULL DEFAULT '[]',
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tp_members_team ON tp_members(team_id);
