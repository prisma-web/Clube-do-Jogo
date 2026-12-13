import { isoAt, randomToken, sha256 } from "../crypto";
import type { GoogleProfile } from "./google";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const REFRESH_REUSE_GRACE_MS = 10_000;

export type Platform = "web" | "mobile";

export type OAuthState =
  | { platform: "web"; codeVerifier: string; redirectUri: string; nextPath: string }
  | { platform: "mobile"; codeVerifier: string; redirectUri: string; nextPath: string; clientCodeChallenge: string };

export type SessionUser = { sessionId: string; userId: string; email: string };

export type RefreshOutcome =
  | { kind: "rotated"; session: SessionUser; refreshToken: string }
  | { kind: "grace"; session: SessionUser }
  | { kind: "reused" }
  | { kind: "invalid" };

export type LogoutScope = "current" | "others" | "all";

type SessionRow = { id: string; user_id: string; email_norm: string };

function toSessionUser(row: SessionRow): SessionUser {
  return { sessionId: row.id, userId: row.user_id, email: row.email_norm };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function saveOAuthState(db: D1Database, state: string, value: OAuthState, expiresAt: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO auth_oauth_states (state, code_verifier, platform, redirect_uri, next_path, client_code_challenge, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(
      state,
      value.codeVerifier,
      value.platform,
      value.redirectUri,
      value.nextPath,
      value.platform === "mobile" ? value.clientCodeChallenge : null,
      isoAt(expiresAt),
    )
    .run();
}

export async function takeOAuthState(db: D1Database, state: string, now: number): Promise<OAuthState | null> {
  const row = await db
    .prepare(
      `DELETE FROM auth_oauth_states WHERE state = ?1
       RETURNING code_verifier, platform, redirect_uri, next_path, client_code_challenge, expires_at`,
    )
    .bind(state)
    .first<{
      code_verifier: string;
      platform: Platform;
      redirect_uri: string;
      next_path: string;
      client_code_challenge: string | null;
      expires_at: string;
    }>();
  if (!row || row.expires_at <= isoAt(now)) return null;
  const base = { codeVerifier: row.code_verifier, redirectUri: row.redirect_uri, nextPath: row.next_path };
  return row.platform === "mobile"
    ? { platform: "mobile", ...base, clientCodeChallenge: row.client_code_challenge ?? "" }
    : { platform: "web", ...base };
}

export async function resolveIdentity(db: D1Database, profile: GoogleProfile, now: number): Promise<{ userId: string; email: string } | null> {
  const email = normalizeEmail(profile.email);
  const bySub = db.prepare(`SELECT user_id, email_norm FROM auth_identities WHERE google_sub = ?1`).bind(profile.sub);
  const toIdentity = (row: { user_id: string; email_norm: string } | null) => row && { userId: row.user_id, email: row.email_norm };

  const existing = await bySub.first<{ user_id: string; email_norm: string }>();
  if (existing) return toIdentity(existing);

  const linked = await db
    .prepare(
      `UPDATE auth_identities
       SET google_sub = ?1, linked_at = ?2, display_name = COALESCE(display_name, ?3), avatar_url = COALESCE(avatar_url, ?4)
       WHERE email_norm = ?5 AND google_sub IS NULL
       RETURNING user_id, email_norm`,
    )
    .bind(profile.sub, isoAt(now), profile.name, profile.picture, email)
    .first<{ user_id: string; email_norm: string }>();
  if (linked) return toIdentity(linked);

  await db
    .prepare(
      `INSERT INTO auth_identities (user_id, google_sub, email_norm, display_name, avatar_url, created_at, linked_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT DO NOTHING`,
    )
    .bind(crypto.randomUUID(), profile.sub, email, profile.name, profile.picture, isoAt(now))
    .run();
  return toIdentity(await bySub.first<{ user_id: string; email_norm: string }>());
}

export async function createSession(
  db: D1Database,
  userId: string,
  userAgent: string | null,
  now: number,
): Promise<{ sessionId: string; refreshToken: string }> {
  const sessionId = crypto.randomUUID();
  const refreshToken = randomToken();
  await db
    .prepare(
      `INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at, user_agent, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
    .bind(sessionId, userId, await sha256(refreshToken), isoAt(now + SESSION_TTL_MS), userAgent, isoAt(now))
    .run();
  return { sessionId, refreshToken };
}

export async function saveExchangeCode(
  db: D1Database,
  code: string,
  value: { userId: string; sessionId: string; refreshToken: string; clientCodeChallenge: string },
  expiresAt: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO auth_exchange_codes (code_hash, user_id, session_id, refresh_token, client_code_challenge, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
    .bind(await sha256(code), value.userId, value.sessionId, value.refreshToken, value.clientCodeChallenge, isoAt(expiresAt))
    .run();
}

export async function takeExchangeCode(
  db: D1Database,
  code: string,
  now: number,
): Promise<{ session: SessionUser; refreshToken: string; clientCodeChallenge: string } | null> {
  const codeHash = await sha256(code);
  const [found] = await db.batch<SessionRow & { refresh_token: string; client_code_challenge: string; expires_at: string }>([
    db
      .prepare(
        `SELECT c.session_id AS id, c.user_id, i.email_norm, c.refresh_token, c.client_code_challenge, c.expires_at
         FROM auth_exchange_codes c JOIN auth_identities i ON i.user_id = c.user_id
         WHERE c.code_hash = ?1`,
      )
      .bind(codeHash),
    db.prepare(`DELETE FROM auth_exchange_codes WHERE code_hash = ?1`).bind(codeHash),
  ]);
  const row = found.results[0];
  if (!row || row.expires_at <= isoAt(now)) return null;
  return { session: toSessionUser(row), refreshToken: row.refresh_token, clientCodeChallenge: row.client_code_challenge };
}

export async function rotateRefreshToken(db: D1Database, refreshToken: string, now: number): Promise<RefreshOutcome> {
  const oldHash = await sha256(refreshToken);
  const nextToken = randomToken();
  const nextHash = await sha256(nextToken);
  const nowIso = isoAt(now);
  const [, , rotated] = await db.batch<SessionRow>([
    db
      .prepare(
        `UPDATE auth_sessions SET refresh_token_hash = ?1, expires_at = ?2
         WHERE refresh_token_hash = ?3 AND revoked_at IS NULL AND expires_at > ?4`,
      )
      .bind(nextHash, isoAt(now + SESSION_TTL_MS), oldHash, nowIso),
    db
      .prepare(
        `INSERT INTO auth_used_refresh_tokens (token_hash, session_id, used_at)
         SELECT ?1, id, ?2 FROM auth_sessions WHERE refresh_token_hash = ?3`,
      )
      .bind(oldHash, nowIso, nextHash),
    db
      .prepare(
        `SELECT s.id, s.user_id, i.email_norm FROM auth_sessions s JOIN auth_identities i ON i.user_id = s.user_id
         WHERE s.refresh_token_hash = ?1`,
      )
      .bind(nextHash),
  ]);
  const row = rotated.results[0];
  if (row) return { kind: "rotated", session: toSessionUser(row), refreshToken: nextToken };

  const used = await db
    .prepare(
      `SELECT s.id, s.user_id, i.email_norm, u.used_at
       FROM auth_used_refresh_tokens u
       JOIN auth_sessions s ON s.id = u.session_id
       JOIN auth_identities i ON i.user_id = s.user_id
       WHERE u.token_hash = ?1 AND s.revoked_at IS NULL AND s.expires_at > ?2`,
    )
    .bind(oldHash, nowIso)
    .first<SessionRow & { used_at: string }>();
  if (!used) return { kind: "invalid" };
  if (used.used_at > isoAt(now - REFRESH_REUSE_GRACE_MS)) return { kind: "grace", session: toSessionUser(used) };
  await db.prepare(`UPDATE auth_sessions SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL`).bind(nowIso, used.id).run();
  return { kind: "reused" };
}

export async function revokeSessions(db: D1Database, refreshToken: string, scope: LogoutScope, now: number): Promise<void> {
  const session = await db
    .prepare(`SELECT id, user_id FROM auth_sessions WHERE refresh_token_hash = ?1 AND revoked_at IS NULL`)
    .bind(await sha256(refreshToken))
    .first<{ id: string; user_id: string }>();
  if (!session) return;
  const [where, ...params] = {
    current: ["id = ?2", session.id],
    others: ["user_id = ?2 AND id <> ?3", session.user_id, session.id],
    all: ["user_id = ?2", session.user_id],
  }[scope];
  await db
    .prepare(`UPDATE auth_sessions SET revoked_at = ?1 WHERE revoked_at IS NULL AND ${where}`)
    .bind(isoAt(now), ...params)
    .run();
}

export async function purgeExpired(db: D1Database, now: number): Promise<void> {
  const nowIso = isoAt(now);
  await db.batch([
    db.prepare(`DELETE FROM auth_oauth_states WHERE expires_at <= ?1`).bind(nowIso),
    db.prepare(`DELETE FROM auth_exchange_codes WHERE expires_at <= ?1`).bind(nowIso),
    db.prepare(`DELETE FROM auth_sessions WHERE expires_at <= ?1 OR revoked_at IS NOT NULL`).bind(nowIso),
    db.prepare(`DELETE FROM auth_used_refresh_tokens WHERE used_at <= ?1`).bind(isoAt(now - SESSION_TTL_MS)),
  ]);
}
