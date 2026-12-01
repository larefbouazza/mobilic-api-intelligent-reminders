ALTER TABLE demo_sessions ADD COLUMN push_endpoint TEXT;
ALTER TABLE demo_sessions ADD COLUMN push_due INTEGER;
ALTER TABLE demo_sessions ADD COLUMN push_status TEXT NOT NULL DEFAULT 'none';
CREATE INDEX IF NOT EXISTS demo_sessions_push_due ON demo_sessions(push_due);
