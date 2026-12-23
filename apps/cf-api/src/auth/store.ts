import { SESSION_TTL_MS } from "@clube-do-jogo/domain/auth";
import { base64url, deriveHmacKey, isoAt, randomToken, sha256 } from "../crypto";
import type { Env } from "../env";
import type { GoogleProfile } from "./google";

export const REFRESH_REUSE_GRACE_MS = 60_000;
const GOOGLE_MAIL_DOMAINS = ["gmail.com", "googlemail.com"];

export type Platform = "web" | "mobile";

export type OAuthState =
  | { platform: "web"; codeVerifier: string; redirectUri: string; nextPath: string }
  | { platform: "mobile"; codeVerifier: string; redirectUri: string; nextPath: string; clientCodeChallenge: string };

export type SessionUser = { sessionId: string; userId: string; email: string; expiresAt?: number };

export type RefreshOutcome =
  | { kind: "renewed"; session: SessionUser; refreshToken: string }
  | { kind: "grace"; session: SessionUser }
  | { kind: "reused" }
  | { kind: "invalid" };

export type LogoutScope = "current" | "others" | "all";

type SessionRow = { id: string; user_id: string; email_norm: string };

const SESSION_BY_REFRESH_HASH = `SELECT s.id, s.user_id, i.email_norm FROM auth_sessions s JOIN auth_identities i ON i.user_id = s.user_id
  WHERE s.refresh_token_hash = ?1`;

function toSessionUser(row: SessionRow): SessionUser {
  return { sessionId: row.id, userId: row.user_id, email: row.email_norm };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function googleOwnsEmail(profile: GoogleProfile, email: string): boolean {
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return GOOGLE_MAIL_DOMAINS.includes(domain) || profile.hostedDomain === domain;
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

  if (googleOwnsEmail(profile, email)) {
    const linked = await db
      .prepare(
        `UPDATE auth_identities
         SET google_sub = ?1, linked_at = ?2, legacy_link_allowed = 0,
             display_name = COALESCE(display_name, ?3), avatar_url = COALESCE(avatar_url, ?4)
         WHERE email_norm = ?5 AND google_sub IS NULL AND legacy_link_allowed = 1
         RETURNING user_id, email_norm`,
      )
      .bind(profile.sub, isoAt(now), profile.name, profile.picture, email)
      .first<{ user_id: string; email_norm: string }>();
    if (linked) return toIdentity(linked);
  }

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

export async function hasActiveSession(db: D1Database, userId: string, sessionId: string, now: number): Promise<boolean> {
  const row = await db
    .prepare(`SELECT 1 AS ok FROM auth_sessions WHERE id = ?1 AND user_id = ?2 AND revoked_at IS NULL AND expires_at > ?3`)
    .bind(sessionId, userId, isoAt(now))
    .first<{ ok: number }>();
  return row?.ok === 1;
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
  value: { userId: string; clientCodeChallenge: string; userAgent: string | null },
  expiresAt: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO auth_exchange_codes (code_hash, user_id, client_code_challenge, user_agent, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
    .bind(await sha256(code), value.userId, value.clientCodeChallenge, value.userAgent, isoAt(expiresAt))
    .run();
}

export async function redeemExchangeCode(
  db: D1Database,
  code: string,
  codeVerifier: string,
  now: number,
): Promise<{ session: SessionUser; refreshToken: string } | null> {
  const codeHash = await sha256(code);
  const refreshToken = randomToken();
  const refreshHash = await sha256(refreshToken);
  const nowIso = isoAt(now);
  const [, , opened] = await db.batch<SessionRow>([
    db
      .prepare(
        `INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at, user_agent, created_at)
         SELECT ?1, c.user_id, ?2, ?3, c.user_agent, ?4
         FROM auth_exchange_codes c JOIN auth_identities i ON i.user_id = c.user_id
         WHERE c.code_hash = ?5 AND c.client_code_challenge = ?6 AND c.expires_at > ?4`,
      )
      .bind(crypto.randomUUID(), refreshHash, isoAt(now + SESSION_TTL_MS), nowIso, codeHash, await sha256(codeVerifier)),
    db.prepare(`DELETE FROM auth_exchange_codes WHERE code_hash = ?1`).bind(codeHash),
    db.prepare(SESSION_BY_REFRESH_HASH).bind(refreshHash),
  ]);
  const row = opened.results[0];
  return row ? { session: toSessionUser(row), refreshToken } : null;
}

async function successorsOf(env: Pick<Env, "JWT_SIGNING_KEY">, refreshToken: string, renewalCodes: readonly string[]) {
  const key = await deriveHmacKey(env.JWT_SIGNING_KEY, "clube-do-jogo:refresh-token:v1");
  return Promise.all(
    renewalCodes.map(async (code) => {
      const token = base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${refreshToken}.${code}`))));
      return { token, hash: await sha256(token) };
    }),
  );
}

export async function rotateRefreshToken(
  env: Pick<Env, "OPS_DB" | "JWT_SIGNING_KEY">,
  refreshToken: string,
  renewalCodes: readonly string[],
  now: number,
): Promise<RefreshOutcome> {
  const db = env.OPS_DB;
  const oldHash = await sha256(refreshToken);
  const [next, earlier = next] = await successorsOf(env, refreshToken, renewalCodes.length ? renewalCodes : [randomToken()]);
  const nowIso = isoAt(now);
  const graceStart = isoAt(now - REFRESH_REUSE_GRACE_MS);
  const [, handedOver, live] = await db.batch<SessionRow & { refresh_token_hash: string }>([
    db
      .prepare(
        `UPDATE auth_sessions SET refresh_token_hash = ?1, expires_at = ?2
         WHERE refresh_token_hash = ?3 AND revoked_at IS NULL AND expires_at > ?4`,
      )
      .bind(next.hash, isoAt(now + SESSION_TTL_MS), oldHash, nowIso),
    db
      .prepare(
        `INSERT INTO auth_used_refresh_tokens (token_hash, session_id, used_at)
         SELECT ?1, id, ?2 FROM auth_sessions WHERE refresh_token_hash IN (?3, ?4)
         ON CONFLICT (token_hash) DO UPDATE SET used_at = excluded.used_at WHERE used_at <= ?5
         RETURNING token_hash`,
      )
      .bind(oldHash, nowIso, next.hash, earlier.hash, graceStart),
    db
      .prepare(
        `SELECT s.id, s.user_id, i.email_norm, s.refresh_token_hash
         FROM auth_sessions s JOIN auth_identities i ON i.user_id = s.user_id
         WHERE s.refresh_token_hash IN (?1, ?2) AND s.revoked_at IS NULL AND s.expires_at > ?3`,
      )
      .bind(next.hash, earlier.hash, nowIso),
  ]);
  const row = live.results[0];
  if (row) {
    const session = toSessionUser(row);
    if (!handedOver.results.length) return { kind: "grace", session };
    return { kind: "renewed", session, refreshToken: row.refresh_token_hash === next.hash ? next.token : earlier.token };
  }

  const used = await db
    .prepare(
      `SELECT s.id, s.user_id, i.email_norm,
              coalesce((SELECT min(n.used_at) FROM auth_used_refresh_tokens n WHERE n.session_id = u.session_id AND n.used_at > u.used_at), u.used_at) AS used_at
       FROM auth_used_refresh_tokens u
       JOIN auth_sessions s ON s.id = u.session_id
       JOIN auth_identities i ON i.user_id = s.user_id
       WHERE u.token_hash = ?1 AND s.revoked_at IS NULL AND s.expires_at > ?2`,
    )
    .bind(oldHash, nowIso)
    .first<SessionRow & { used_at: string }>();
  if (!used) return { kind: "invalid" };
  if (used.used_at > graceStart) return { kind: "grace", session: toSessionUser(used) };
  await db.prepare(`UPDATE auth_sessions SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL`).bind(nowIso, used.id).run();
  return { kind: "reused" };
}

export async function revokeSessions(
  env: Pick<Env, "OPS_DB" | "JWT_SIGNING_KEY">,
  refreshToken: string,
  renewalCodes: readonly string[],
  scope: LogoutScope,
  now: number,
): Promise<{ userId: string; sessionId: string } | null> {
  const db = env.OPS_DB;
  const tokenHash = await sha256(refreshToken);
  const [next = tokenHash, earlier = next] = (await successorsOf(env, refreshToken, renewalCodes)).map(({ hash }) => hash);
  const session = await db
    .prepare(
      `SELECT id, user_id FROM auth_sessions
       WHERE revoked_at IS NULL AND expires_at > ?2
         AND (refresh_token_hash IN (?1, ?4, ?5) OR id = (
           SELECT u.session_id FROM auth_used_refresh_tokens u
           WHERE u.token_hash = ?1 AND (u.used_at > ?3
             OR (SELECT min(n.used_at) FROM auth_used_refresh_tokens n WHERE n.session_id = u.session_id AND n.used_at > u.used_at) > ?3)))`,
    )
    .bind(tokenHash, isoAt(now), isoAt(now - REFRESH_REUSE_GRACE_MS), next, earlier)
    .first<{ id: string; user_id: string }>();
  if (!session) return null;
  const [where, ...params] = {
    current: ["id = ?2", session.id],
    others: ["user_id = ?2 AND id <> ?3", session.user_id, session.id],
    all: ["user_id = ?2", session.user_id],
  }[scope];
  await db
    .prepare(`UPDATE auth_sessions SET revoked_at = ?1 WHERE revoked_at IS NULL AND ${where}`)
    .bind(isoAt(now), ...params)
    .run();
  return { userId: session.user_id, sessionId: session.id };
}

export async function purgeExpired(db: D1Database, now: number): Promise<void> {
  const nowIso = isoAt(now);
  await db.batch([
    db.prepare(`DELETE FROM auth_oauth_states WHERE expires_at <= ?1`).bind(nowIso),
    db.prepare(`DELETE FROM auth_exchange_codes WHERE expires_at <= ?1`).bind(nowIso),
    db.prepare(`DELETE FROM auth_email_codes WHERE expires_at <= ?1`).bind(nowIso),
    db.prepare(`DELETE FROM auth_sessions WHERE expires_at <= ?1 OR revoked_at IS NOT NULL`).bind(nowIso),
    db.prepare(`DELETE FROM auth_used_refresh_tokens WHERE used_at <= ?1`).bind(isoAt(now - SESSION_TTL_MS)),
  ]);
}

export function forgetUser(db: D1Database, userId: string): D1PreparedStatement[] {
  return [
    db.prepare(`DELETE FROM auth_used_refresh_tokens WHERE session_id IN (SELECT id FROM auth_sessions WHERE user_id = ?1)`).bind(userId),
    db.prepare(`DELETE FROM auth_sessions WHERE user_id = ?1`).bind(userId),
    db.prepare(`DELETE FROM auth_exchange_codes WHERE user_id = ?1`).bind(userId),
    db.prepare(`DELETE FROM auth_identities WHERE user_id = ?1`).bind(userId),
  ];
}
