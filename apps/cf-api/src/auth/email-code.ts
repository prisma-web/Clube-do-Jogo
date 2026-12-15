import { EMAIL_CODE } from "@clube-do-jogo/domain/email-code";
import { base64url, deriveHmacKey, isoAt } from "../crypto";
import type { Env } from "../env";

const CODES = 10 ** EMAIL_CODE.length;
const UNBIASED_LIMIT = Math.floor(2 ** 32 / CODES) * CODES;

export type EmailCodeMember = { userId: string; email: string; name: string | null; avatarUrl: string | null };

export function generateEmailCode(): string {
  const [value] = crypto.getRandomValues(new Uint32Array(1));
  return value < UNBIASED_LIMIT ? String(value % CODES).padStart(EMAIL_CODE.length, "0") : generateEmailCode();
}

async function codeHash(env: Env, email: string, code: string): Promise<string> {
  const key = await deriveHmacKey(env.JWT_SIGNING_KEY, "clube-do-jogo:email-code:v1");
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${email}\n${code}`))));
}

export async function issueEmailCode(env: Env, email: string, now: number): Promise<{ code: string; hasAccount: boolean }> {
  const code = generateEmailCode();
  const row = await env.OPS_DB.prepare(
    `INSERT INTO auth_email_codes (email_norm, user_id, code_hash, expires_at)
     VALUES (?1, (SELECT user_id FROM auth_identities WHERE email_norm = ?1), ?2, ?3)
     ON CONFLICT (email_norm) DO UPDATE
       SET user_id = excluded.user_id, code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at
     RETURNING user_id`,
  )
    .bind(email, await codeHash(env, email, code), isoAt(now + EMAIL_CODE.minutes * 60_000))
    .first<{ user_id: string | null }>();
  return { code, hasAccount: Boolean(row?.user_id) };
}

export async function redeemEmailCode(env: Env, email: string, code: string, now: number): Promise<EmailCodeMember | null> {
  const db = env.OPS_DB;
  const [redeemed] = await db.batch<{ user_id: string | null }>([
    db
      .prepare(`DELETE FROM auth_email_codes WHERE email_norm = ?1 AND code_hash = ?2 AND attempts < ?3 AND expires_at > ?4 RETURNING user_id`)
      .bind(email, await codeHash(env, email, code), EMAIL_CODE.tries, isoAt(now)),
    db.prepare(`UPDATE auth_email_codes SET attempts = attempts + 1 WHERE email_norm = ?1`).bind(email),
  ]);
  const userId = redeemed.results[0]?.user_id;
  if (!userId) return null;
  const row = await db
    .prepare(`SELECT email_norm, display_name, avatar_url FROM auth_identities WHERE user_id = ?1`)
    .bind(userId)
    .first<{ email_norm: string; display_name: string | null; avatar_url: string | null }>();
  return row && { userId, email: row.email_norm, name: row.display_name, avatarUrl: row.avatar_url };
}
