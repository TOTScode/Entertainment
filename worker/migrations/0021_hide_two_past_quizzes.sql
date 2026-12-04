-- Hide the two retired quizzes from the shared archive without changing history.
CREATE TABLE IF NOT EXISTS hidden_quiz_archive (
  quiz_id INTEGER PRIMARY KEY REFERENCES quizzes(id),
  hidden_at INTEGER NOT NULL,
  reason TEXT NOT NULL
);

INSERT OR IGNORE INTO hidden_quiz_archive (quiz_id, hidden_at, reason)
SELECT id, unixepoch(), 'Owner requested removal from past quizzes'
FROM quizzes
WHERE TRIM(title) IN ('Кто это?', 'Стадион') AND ends_at <= unixepoch();
