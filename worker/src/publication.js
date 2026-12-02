import { activePolicy, preferences, savePreferences } from "./privacy.js";
import { SeasonError } from "./seasons.js";

export const NOTICE_VERSION = "profile-name-avatar-v2";
export const NOTICE_TEXT = "Разрешить показ моего имени Telegram в общей таблице и открытие карточки профиля со статистикой и статусом квалификации другим участникам. Аватар Telegram можно разрешить отдельно. Без разрешения на имя показывается ник приложения или подпись «Участник». Баланс BIST, рискуемые суммы и начисления другим участникам не видны. Администраторы видят имя, аватар и данные профиля независимо от этих настроек. Выбор можно изменить в профиле.";

export async function publicationPrompt(db, id, policy = undefined) {
  if (policy === undefined) policy = await activePolicy(db);
  const version = NOTICE_VERSION + ":" + (policy?.version || "pending");
  const choice = await db.prepare("SELECT public_profile,public_avatar,dismissed FROM publication_choices WHERE user_id=? AND notice_version=? ORDER BY id DESC LIMIT 1").bind(id, version).first();
  const previous = choice || await db.prepare("SELECT public_profile,public_avatar,dismissed FROM publication_choices WHERE user_id=? ORDER BY id DESC LIMIT 1").bind(id).first();
  return {
    version, needs_choice: !choice, text: NOTICE_TEXT, policy,
    pending_policy: !policy,
    requested_profile: Boolean(previous && !previous.dismissed && previous.public_profile),
    requested_avatar: Boolean(previous && !previous.dismissed && previous.public_avatar),
  };
}

export async function savePublicationChoice(db, id, body, now) {
  const policy = await activePolicy(db);
  const prompt = await publicationPrompt(db, id, policy);
  if (body.notice_version !== prompt.version) throw new SeasonError("Условия обновились. Откройте приложение заново.", 409);
  for (const key of ["public_profile", "public_avatar", "dismissed"])
    if (typeof body[key] !== "boolean") throw new SeasonError("Укажите отдельный выбор для профиля и аватара", 400);
  if (body.public_avatar && !body.public_profile) throw new SeasonError("Для показа аватара разрешите открытие профиля", 400);
  const old = await preferences(db, id);
  if (!old) throw new SeasonError("Пользователь не найден", 404);
  if (!body.dismissed && policy && body.public_profile) {
    const user = await db.prepare("SELECT blocked_at FROM users WHERE id=?").bind(id).first();
    if (user?.blocked_at != null) throw new SeasonError("Публикация заблокированного аккаунта недоступна", 403);
  }
  if (!body.dismissed) {
    // A preference collected before publication is not consent to an unseen policy.
    await savePreferences(db, id, {
      public_profile: Boolean(policy && body.public_profile),
      public_name: Boolean(policy && body.public_profile),
      public_avatar: Boolean(policy && body.public_avatar),
      policy_version: policy?.version,
      confirm_consent: body.confirm_consent === true,
    }, now);
  }
  await db.prepare("INSERT INTO publication_choices(user_id,notice_version,policy_version,public_profile,public_avatar,dismissed,created_at) VALUES(?,?,?,?,?,?,?)")
    .bind(id, prompt.version, policy?.version || null, Number(body.public_profile), Number(body.public_avatar), Number(body.dismissed), now).run();
  return { ...(await preferences(db, id)), publication_prompt: await publicationPrompt(db, id, policy) };
}
