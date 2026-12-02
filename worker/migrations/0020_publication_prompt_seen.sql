-- A view receipt is not a grant. Existing submitted choices prove a prior view.
CREATE TABLE publication_prompt_seen (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  notice_version TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL
);
INSERT INTO publication_prompt_seen(user_id,notice_version,first_seen_at)
SELECT c.user_id,c.notice_version,c.created_at FROM publication_choices c
WHERE c.id=(SELECT MIN(first.id) FROM publication_choices first WHERE first.user_id=c.user_id);
