CREATE TABLE study_originals (
 document TEXT PRIMARY KEY REFERENCES study_documents(id) ON DELETE CASCADE,
 bytes BLOB NOT NULL
);
