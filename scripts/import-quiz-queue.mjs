// Owner-triggered content import. Answers arrive through workflow input, never Git.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createDb } from '../worker/test/fake-d1.js';
import { createQuiz } from '../worker/src/quizzes.js';
import { importStatements } from './quiz-import-sql.mjs';

const quizzes = JSON.parse(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs.payload);
if (!Array.isArray(quizzes) || quizzes.length < 1 || quizzes.length > 50) throw Error('Expected 1–50 quizzes');
const adminId = Number(String(process.env.ADMIN_IDS || '').split(',')[0].trim());
if (!Number.isSafeInteger(adminId) || adminId <= 0) throw Error('ADMIN_IDS must contain an administrator');
// Reuse production validation before any remote write.
const local = createDb();
for (const quiz of quizzes) await createQuiz(local, adminId, quiz, Math.floor(Date.now()/1000));
for (const quiz of quizzes) if (quiz.replace_title != null && (typeof quiz.replace_title!=='string' || !quiz.replace_title.trim() || quiz.replace_title.length>120 || quiz.replace_title===quiz.title)) throw Error('Invalid replacement title');
if (new Set(quizzes.map(q=>q.title)).size !== quizzes.length) throw Error('Duplicate import titles');
const quote = v => "'" + String(v).replaceAll("'", "''") + "'";
const run = args => {
  const result = spawnSync('npx', ['--yes','wrangler@4',...args], {encoding:'utf8',maxBuffer:10*1024*1024});
  // Never emit arbitrary CLI output: it can include private content or configuration.
  if (result.status !== 0) throw Error('Cloudflare command failed; import can be retried after checking configuration');
  // Remote file imports emit progress messages even with --json; only SELECT/list need parsing.
  if (args.includes('--file')) return null;
  return JSON.parse(result.stdout);
};
const databases = run(['d1','list','--json']);
const database = databases.find(d=>d.name==='tots');
if (!database) throw Error('Existing tots database not found');
writeFileSync('wrangler.toml',readFileSync('wrangler.toml','utf8').replace('__D1_DATABASE_ID__',database.uuid));
const query = sql => run(['d1','execute','tots','--remote','--json','--command',sql])[0].results;
const titles = quizzes.map(q=>quote(q.title)).join(',');
const existing = query(`SELECT z.title,z.reward,q.position,q.text,q.answers,q.source FROM quizzes z LEFT JOIN quiz_questions q ON q.quiz_id=z.id WHERE z.title IN (${titles}) ORDER BY z.id,q.position`);
for (const quiz of quizzes) {
  const rows=existing.filter(r=>r.title===quiz.title);
  if (rows.length && (rows.some(r=>r.reward!==Math.round(quiz.reward*10000)) || rows.some(r=>r.text!=null && (!quiz.questions[r.position-1] || r.text!==quiz.questions[r.position-1].text || r.answers!==JSON.stringify(quiz.questions[r.position-1].answers) || r.source!==quiz.questions[r.position-1].source)))) throw Error('Existing title conflicts with import; no writes performed');
}
const ts=Math.floor(Date.now()/1000);
const statements=importStatements(quizzes,adminId,ts);
const dir=mkdtempSync(join(tmpdir(),'tots-quiz-import-'));
try {
  const file=join(dir,'import.sql');writeFileSync(file,statements.join('\n'),{mode:0o600});
  run(['d1','execute','tots','--remote','--json','--file',file]);
  const result=query(`SELECT COUNT(DISTINCT z.id) quizzes,COUNT(q.id) questions,MIN(z.starts_at) first_start,MAX(z.ends_at) last_end FROM quizzes z JOIN quiz_questions q ON q.quiz_id=z.id WHERE z.title IN (${titles})`)[0];
  if(result.quizzes!==quizzes.length || result.questions!==quizzes.reduce((n,q)=>n+q.questions.length,0))throw Error('Import verification failed');
  const futureBasic=query(`SELECT COUNT(*) count FROM quizzes WHERE title LIKE 'Футбольная база %' AND starts_at>${ts}`)[0].count;
  const summary=`Imported/verified ${result.quizzes} quizzes, ${result.questions} questions. First start: ${new Date(result.first_start*1000).toISOString()}. Queue end: ${new Date(result.last_end*1000).toISOString()}. Remaining future basic quizzes: ${futureBasic}.`;
  console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
} finally {rmSync(dir,{recursive:true,force:true});}
