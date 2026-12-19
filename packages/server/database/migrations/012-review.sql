ALTER TABLE mistakes ADD COLUMN next_review TEXT;
ALTER TABLE mistakes ADD COLUMN review_stage INTEGER NOT NULL DEFAULT 0;
CREATE INDEX mistakes_schedule ON mistakes(user_id,next_review,created_at);
