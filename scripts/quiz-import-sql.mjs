const quote = v => "'" + String(v).replaceAll("'", "''") + "'";
export function importStatements(quizzes, adminId, ts) {
const statements=[];
for(const quiz of quizzes){
  // Append after the last scheduled end. If empty, follow createQuiz's midnight schedule.
  statements.push(`WITH cfg AS (SELECT COALESCE(json_extract((SELECT value FROM api_state WHERE key='quiz_settings'),'$.every_days'),1) days, COALESCE(json_extract((SELECT value FROM api_state WHERE key='quiz_settings'),'$.attempts'),1) attempts, COALESCE(json_extract((SELECT value FROM api_state WHERE key='quiz_settings'),'$.time_limit'),20) seconds), tail AS (SELECT MAX(ends_at) ending FROM quizzes)
INSERT INTO quizzes(title,reward,position,starts_at,ends_at,created_by,created_at,updated_at,attempts_limit,time_limit)
SELECT ${quote(quiz.title)},${Math.round(quiz.reward*10000)},(SELECT COALESCE(MAX(position),0)+1 FROM quizzes),MAX(COALESCE(ending,0),${ts}),CASE WHEN ending>${ts} THEN ending+days*86400 ELSE ((${ts}+10800)/86400+1)*86400-10800+(days-1)*86400 END,${adminId},${ts},${ts},attempts,seconds FROM cfg,tail WHERE NOT EXISTS(SELECT 1 FROM quizzes WHERE title=${quote(quiz.title)});`);
  quiz.questions.forEach((q,i)=>statements.push(`INSERT INTO quiz_questions(quiz_id,position,text,answers,source) SELECT id,${i+1},${quote(q.text)},${quote(JSON.stringify(q.answers))},${quote(q.source)} FROM quizzes z WHERE title=${quote(quiz.title)} AND NOT EXISTS(SELECT 1 FROM quiz_questions WHERE quiz_id=z.id AND position=${i+1});`));
}
return statements;
}
