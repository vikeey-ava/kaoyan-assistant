CREATE TABLE study_documents(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL, created INTEGER NOT NULL, pages INTEGER NOT NULL
);
CREATE INDEX documents_owner ON study_documents(owner,created);
CREATE TABLE study_passages(
 document TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
 page INTEGER NOT NULL, seq INTEGER NOT NULL, content TEXT NOT NULL,
 PRIMARY KEY(document,page,seq)
);
