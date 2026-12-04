// Read-only production verification. Never print identities, balances, choices or raw CLI output.
import { spawnSync } from 'node:child_process';

export const AUDIT_QUERIES = [
  ['quiz_archive', `SELECT
    (SELECT COUNT(*) FROM hidden_quiz_archive h JOIN quizzes z ON z.id=h.quiz_id WHERE TRIM(z.title)='Кто это?') AS hidden_who_quizzes,
    (SELECT COUNT(*) FROM hidden_quiz_archive h JOIN quizzes z ON z.id=h.quiz_id WHERE TRIM(z.title)='Стадион') AS hidden_stadium_quizzes,
    (SELECT COUNT(*) FROM quizzes z WHERE TRIM(z.title) IN ('Кто это?','Стадион') AND z.ends_at<=unixepoch() AND NOT EXISTS(SELECT 1 FROM hidden_quiz_archive h WHERE h.quiz_id=z.id)) AS remaining_target_quizzes`],
  ['accounts', `SELECT COUNT(*) AS registered_users,
    COALESCE(SUM(NULLIF(TRIM(nickname),'') IS NOT NULL),0) AS app_nickname_present,
    COALESCE(SUM(NULLIF(TRIM(COALESCE(first_name,'') || ' ' || COALESCE(last_name,'')),'') IS NOT NULL),0) AS telegram_name_present,
    COALESCE(SUM(public_profile=1),0) AS profiles_enabled,
    COALESCE(SUM(public_avatar=1),0) AS avatars_enabled,
    COALESCE(SUM(public_name=1),0) AS names_enabled,
    COALESCE(SUM(public_avatar=1 AND public_profile=0),0) AS avatars_without_public_profile
    FROM users`],
  ['views', `SELECT COUNT(*) AS users_with_view_receipt FROM publication_prompt_seen`],
  ['popup', `SELECT COUNT(*) AS recorded_submissions,COUNT(DISTINCT user_id) AS users_with_submission,
    COALESCE(SUM(dismissed=1),0) AS closed_without_saving,
    COALESCE(SUM(dismissed=0),0) AS save_button_submissions,
    COALESCE(SUM(dismissed=0 AND policy_version IS NULL),0) AS pending_policy_submissions,
    COALESCE(SUM(dismissed=0 AND policy_version IS NOT NULL),0) AS published_policy_submissions
    FROM publication_choices`],
  ['consent', `SELECT
    (SELECT COUNT(*) FROM policy_documents WHERE published_at IS NOT NULL) AS published_policies,
    (SELECT COUNT(*) FROM users u WHERE public_profile=1 AND COALESCE((SELECT granted FROM privacy_events e WHERE e.user_id=u.id AND purpose='public_profile' ORDER BY id DESC LIMIT 1),0)<>1) AS profiles_without_recorded_grant,
    (SELECT COUNT(*) FROM users u WHERE public_name=1 AND COALESCE((SELECT granted FROM privacy_events e WHERE e.user_id=u.id AND purpose='public_name' ORDER BY id DESC LIMIT 1),0)<>1) AS names_without_recorded_grant,
    (SELECT COUNT(*) FROM users u WHERE public_avatar=1 AND COALESCE((SELECT granted FROM privacy_events e WHERE e.user_id=u.id AND purpose='public_avatar' ORDER BY id DESC LIMIT 1),0)<>1) AS avatars_without_recorded_grant,
    (SELECT COUNT(*) FROM users u WHERE public_profile=1 AND EXISTS(SELECT 1 FROM publication_choices c WHERE c.user_id=u.id AND c.dismissed=0 AND c.public_profile=1 AND c.policy_version IS NOT NULL)) AS enabled_profiles_with_popup_confirmation,
    (SELECT COUNT(*) FROM privacy_events WHERE purpose IN ('public_profile','public_avatar') AND granted=1) AS recorded_publication_grants`],
];

export function auditCounts(db) {
  return Object.fromEntries(AUDIT_QUERIES.map(([key, sql]) => [key, db.prepare(sql).get()]));
}

if (process.argv[1]?.endsWith('/audit-publication.mjs')) {
  for (const [label, sql] of AUDIT_QUERIES) {
    const result = spawnSync('npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'tots', '--remote', '--json', '--command', sql], {encoding:'utf8',maxBuffer:1024*1024});
    if (result.status !== 0) throw Error('Read-only publication audit failed; no data was changed');
    let rows;
    try { rows = JSON.parse(result.stdout)[0].results; } catch { throw Error('Unexpected audit response; raw output suppressed'); }
    const counts = rows[0];
    if (!counts || Object.values(counts).some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('Unexpected aggregate values; output suppressed');
    console.log('Publication audit ' + label + ': ' + JSON.stringify(counts));
  }
}
