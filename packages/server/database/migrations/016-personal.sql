CREATE TABLE personal_settings (
 owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 nickname TEXT NOT NULL,
 bio TEXT NOT NULL,
 accent TEXT NOT NULL,
 avatar TEXT
);
