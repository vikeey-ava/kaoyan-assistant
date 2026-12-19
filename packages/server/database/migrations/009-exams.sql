CREATE TABLE exams (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject TEXT NOT NULL, paper TEXT NOT NULL, answers TEXT NOT NULL,
 started INTEGER NOT NULL, deadline INTEGER, finished INTEGER, correct INTEGER
);
CREATE UNIQUE INDEX active_exam ON exams(owner) WHERE finished IS NULL;
CREATE INDEX exam_history ON exams(owner,started DESC);
