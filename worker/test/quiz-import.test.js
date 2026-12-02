import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './fake-d1.js';
import { importStatements } from '../../scripts/quiz-import-sql.mjs';
import { createQuiz } from '../src/quizzes.js';

const payload=Array.from({length:10},(_,i)=>({title:'Import '+i,reward:1,questions:[{text:'Question '+i,answers:['answer'],source:'https://www.theifab.com/'}]}));
test('quiz import appends ten entries, preserves current answers and rewards, and is repeatable',async()=>{
 const db=createDb(),ts=Date.parse('2026-12-02T10:00:00+03:00')/1000;
 const current=await createQuiz(db,1,{title:'Existing',reward:2,questions:payload[0].questions},ts);
 const before=db.raw.prepare('SELECT * FROM quizzes WHERE id=?').get(current);
 db.raw.exec("INSERT INTO users(id,first_name,created_at) VALUES(7,'test',0); INSERT INTO quiz_answers(user_id,question_id,opened_at,attempts,correct,answer) VALUES(7,1,1,1,1,'answer'); INSERT INTO transactions(user_id,amount,type,created_at) VALUES(7,20000,'quiz_reward',1)");
 const sql=importStatements(payload,1,ts).join('\n');
 db.raw.exec(sql);db.raw.exec(sql);
 assert.deepEqual(db.raw.prepare('SELECT * FROM quizzes WHERE id=?').get(current),before);
 assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM quizzes').get().n,11);
 assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM quiz_questions').get().n,11);
 assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM quiz_answers').get().n,1);
 assert.equal(db.raw.prepare('SELECT SUM(amount) n FROM transactions').get().n,20000);
 const added=db.raw.prepare('SELECT * FROM quizzes WHERE id<>? ORDER BY position').all(current);
 assert.equal(added[0].starts_at,before.ends_at);
 for(let i=0;i<added.length;i++){
   assert.equal(added[i].ends_at-added[i].starts_at,86400);
   assert.equal(added[i].time_limit,20);assert.equal(added[i].attempts_limit,1);
   if(i)assert.equal(added[i].starts_at,added[i-1].ends_at);
 }
});
test('empty queue uses the existing midnight schedule and configured interval',()=>{
 const db=createDb(),ts=Date.parse('2026-12-02T10:00:00+03:00')/1000;
 db.raw.exec(`UPDATE api_state SET value='{"every_days":2,"attempts":1,"time_limit":20}' WHERE key='quiz_settings'`);
 db.raw.exec(importStatements(payload,1,ts).join('\n'));
 const rows=db.raw.prepare('SELECT * FROM quizzes ORDER BY position').all();
 assert.equal(rows[0].starts_at,ts);
 assert.equal(rows[0].ends_at,Date.parse('2026-12-04T00:00:00+03:00')/1000);
 assert.equal(rows[1].starts_at,rows[0].ends_at);
 assert.equal(rows[1].ends_at-rows[1].starts_at,172800);
});

test('replacement preserves live quizzes, answers and queue times while versioning future questions',async()=>{
 const db=createDb(),ts=Date.parse('2026-12-02T10:00:00+03:00')/1000;
 const current=await createQuiz(db,1,{...payload[0],title:'Basic live'},ts);
 const future=await createQuiz(db,1,{...payload[1],title:'Basic future'},ts);
 const futureBefore=db.raw.prepare('SELECT * FROM quizzes WHERE id=?').get(future);
 db.raw.exec("INSERT INTO users(id,first_name,created_at) VALUES(7,'test',0); INSERT INTO quiz_answers(user_id,question_id,opened_at) VALUES(7,1,1)");
 const replacement=[{...payload[2],replace_title:'Basic live',title:'Hard live fallback'},{...payload[3],replace_title:'Basic future',title:'Hard future'}];
 db.raw.exec(importStatements(replacement,1,ts+1).join('\n'));
 const version=db.raw.prepare('SELECT version FROM quiz_questions WHERE quiz_id=?').get(future).version;
 assert.equal(version,2);
 db.raw.exec(importStatements(replacement,1,ts+1).join('\n'));
 assert.equal(db.raw.prepare('SELECT version FROM quiz_questions WHERE quiz_id=?').get(future).version,version);
 assert.equal(db.raw.prepare('SELECT title FROM quizzes WHERE id=?').get(current).title,'Basic live');
 const after=db.raw.prepare('SELECT * FROM quizzes WHERE id=?').get(future);
 assert.equal(after.title,'Hard future');assert.equal(after.starts_at,futureBefore.starts_at);assert.equal(after.ends_at,futureBefore.ends_at);
 assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM quizzes').get().n,3);
 assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM quiz_answers').get().n,1);
 assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM content_versions WHERE kind='question' AND target_id=(SELECT id FROM quiz_questions WHERE quiz_id=?)").get(future).n,2);
});
