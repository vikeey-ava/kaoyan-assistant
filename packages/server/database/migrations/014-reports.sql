CREATE TABLE reports(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created INTEGER NOT NULL, snapshot TEXT NOT NULL, ai INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued', lease INTEGER NOT NULL DEFAULT 0,
 result TEXT, unread INTEGER NOT NULL DEFAULT 0, transport TEXT
);
CREATE UNIQUE INDEX report_active ON reports(owner) WHERE state IN ('queued','running');
CREATE INDEX report_history ON reports(owner,created DESC);
CREATE INDEX report_queue ON reports(state,lease);
