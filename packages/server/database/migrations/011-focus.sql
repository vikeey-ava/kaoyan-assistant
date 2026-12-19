CREATE TABLE focus_sessions (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject TEXT NOT NULL,
 minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 120),
 deadline INTEGER,
 remaining INTEGER,
 CHECK ((deadline IS NULL) <> (remaining IS NULL))
);
CREATE INDEX focus_history ON focus_sessions(owner,deadline);
CREATE INDEX focus_period ON focus_sessions(deadline);
CREATE TABLE focus_public (
 owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);
