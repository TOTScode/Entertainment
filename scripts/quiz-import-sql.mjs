const quote = v => "'" + String(v).replaceAll("'", "''") + "'";
export function importStatements(quizzes, adminId, ts) {
const statements=[];
for(const quiz of quizzes){
  if (quiz.replace_title && quiz.replace_title !== quiz.title) {
    // Rewrite only an unopened future entry; never change a live/answered quiz.
    // Question-version triggers retain the original text/answers in content_versions.
    const eligible = `starts_at>${ts} AND NOT EXISTS(SELECT 1 FROM quiz_answers a JOIN quiz_questions q ON q.id=a.question_id WHERE q.quiz_id=quizzes.id) AND (SELECT COUNT(*) FROM quiz_questions WHERE quiz_id=quizzes.id)=${quiz.questions.length}`;
    statements.push(`UPDATE quizzes SET title=${quote(quiz.title)},updated_at=${ts} WHERE title=${quote(quiz.replace_title)} AND ${eligible} AND NOT EXISTS(SELECT 1 FROM quizzes WHERE title=${quote(quiz.title)});`);
    quiz.questions.forEach((q,i)=>statements.push(`UPDATE quiz_questions SET text=${quote(q.text)},answers=${quote(JSON.stringify(q.answers))},source=${quote(q.source)},version=version+1 WHERE position=${i+1} AND quiz_id IN(SELECT id FROM quizzes WHERE title=${quote(quiz.title)} AND ${eligible}) AND (text<>${quote(q.text)} OR answers<>${quote(JSON.stringify(q.answers))} OR source<>${quote(q.source)});`));
  }
  // Append after the last scheduled end. If empty, follow createQuiz's midnight schedule.
  statements.push(`WITH cfg AS (SELECT COALESCE(json_extract((SELECT value FROM api_state WHERE key='quiz_settings'),'$.every_days'),1) days, COALESCE(json_extract((SELECT value FROM api_state WHERE key='quiz_settings'),'$.attempts'),1) attempts, COALESCE(json_extract((SELECT value FROM api_state WHERE key='quiz_settings'),'$.time_limit'),20) seconds), tail AS (SELECT MAX(ends_at) ending FROM quizzes)
INSERT INTO quizzes(title,reward,position,starts_at,ends_at,created_by,created_at,updated_at,attempts_limit,time_limit)
SELECT ${quote(quiz.title)},${Math.round(quiz.reward*10000)},(SELECT COALESCE(MAX(position),0)+1 FROM quizzes),MAX(COALESCE(ending,0),${ts}),CASE WHEN ending>${ts} THEN ending+days*86400 ELSE ((${ts}+10800)/86400+1)*86400-10800+(days-1)*86400 END,${adminId},${ts},${ts},attempts,seconds FROM cfg,tail WHERE NOT EXISTS(SELECT 1 FROM quizzes WHERE title=${quote(quiz.title)});`);
  quiz.questions.forEach((q,i)=>statements.push(`INSERT INTO quiz_questions(quiz_id,position,text,answers,source) SELECT id,${i+1},${quote(q.text)},${quote(JSON.stringify(q.answers))},${quote(q.source)} FROM quizzes z WHERE title=${quote(quiz.title)} AND NOT EXISTS(SELECT 1 FROM quiz_questions WHERE quiz_id=z.id AND position=${i+1});`));
}
return statements;
}
