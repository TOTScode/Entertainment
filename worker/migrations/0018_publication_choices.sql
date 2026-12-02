-- Append-only choices: existing accounts are asked on their next app visit.
CREATE TABLE publication_choices (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  notice_version TEXT NOT NULL,
  policy_version TEXT,
  public_profile INTEGER NOT NULL CHECK(public_profile IN (0,1)),
  public_avatar INTEGER NOT NULL CHECK(public_avatar IN (0,1)),
  dismissed INTEGER NOT NULL CHECK(dismissed IN (0,1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX publication_choices_user ON publication_choices(user_id,notice_version,id);
