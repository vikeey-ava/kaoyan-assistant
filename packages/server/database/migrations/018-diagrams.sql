-- Published figures remain available to previous exam snapshots.
CREATE TABLE bank_diagrams(id TEXT PRIMARY KEY REFERENCES question_images(id));
CREATE INDEX mistake_diagrams ON mistakes(user_id,json_extract(data,'$.diagram'));
