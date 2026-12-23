import { safeNext, SESSION_TTL_MS } from "@clube-do-jogo/domain/auth";
import { emailCodeMessage, isEmailAddress } from "@clube-do-jogo/domain/email-code";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomToken, sha256 } from "../crypto";
import type { AppEnv, Env } from "../env";
import { afterResponse } from "../middleware/body";
import { clientIp, edgeLimit, hitBucket, tooManyRequests } from "../middleware/rate-limit";
import { requireUser } from "../middleware/require-user";
import type { Fetcher } from "../push/message";
import { stopUserPush } from "../push/store";
import { hubStub, userHub } from "../realtime/deliver";
import { rowsOf } from "../realtime/postgrest";
import { CLOSE_LOGGED_OUT_REASON, CLOSE_SIGNED_OUT } from "../realtime/protocol";
import type { SendEmail } from "./email";
import { issueEmailCode, redeemEmailCode } from "./email-code";
import { ensureProfile, serviceDatabase } from "./ensure-profile";
import { authorizationUrl, exchangeCode, type GoogleDeps } from "./google";
import {
  createSession,
  forgetUser,
  hasActiveSession,
  normalizeEmail,
  redeemExchangeCode,
  resolveIdentity,
  revokeSessions,
  rotateRefreshToken,
  saveExchangeCode,
  saveOAuthState,
  takeOAuthState,
  type LogoutScope,
  type OAuthState,
  type SessionUser,
} from "./store";
import { ACCESS_TOKEN_TTL_SECONDS, issueAccessToken } from "./tokens";

const STATE_TTL_MS = 10 * 60 * 1000;
const EXCHANGE_CODE_TTL_MS = 60 * 1000;
const REFRESH_COOKIE = "refresh_token";
const STATE_COOKIE = "oauth_state";
const CODE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const LOGOUT_SCOPES: readonly LogoutScope[] = ["current", "others", "all"];

const ACCOUNT_OUTCOMES: ReadonlySet<unknown> = new Set(["deleted", "anonymized", "absent"]);

export type AuthDeps = { google: GoogleDeps; fetch: Fetcher; email: (env: Env) => SendEmail | null; now: () => number };

async function disconnectRealtime(env: Env, scope: LogoutScope, revoked: { userId: string; sessionId: string }, now: number): Promise<void> {
  const user = userHub(env, revoked.userId);
  if (!user) return;
  const code = CLOSE_SIGNED_OUT;
  const reason = CLOSE_LOGGED_OUT_REASON;
  const { userId, sessionId } = revoked;
  const [targets] = await Promise.all([
    user.trackedTargets(now),
    scope === "all"
      ? user.disconnectAll(code, reason)
      : scope === "current"
        ? user.disconnectSession(sessionId, code, reason)
        : user.disconnectOtherSessions(userId, sessionId, code, reason),
  ]);
  await Promise.all(
    targets.map(({ scope: targetScope, target }) => {
      const hub = hubStub(env, targetScope, target);
      if (!hub) return 0;
      if (scope === "all") return hub.disconnectUser(userId, code, reason);
      if (scope === "current") return hub.disconnectSession(sessionId, code, reason);
      return hub.disconnectOtherSessions(userId, sessionId, code, reason);
    }),
  );
}

type Body = Record<string, unknown>;

async function readBody(c: Context<AppEnv>): Promise<Body> {
  const body: unknown = await c.req.json().catch(() => null);
  return body && typeof body === "object" ? (body as Body) : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function withParams(url: string, params: Record<string, string>): string {
  const target = new URL(url);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return target.toString();
}

function mobileCallbacks(env: Env): string[] {
  return env.MOBILE_SCHEMES.split(",").map((scheme) => `${scheme.trim()}://auth/callback`);
}

function schemeTag(callback: string): string {
  return `${callback.slice(0, callback.indexOf(":"))}.`;
}

function newState(start: OAuthState): string {
  return start.platform === "mobile" ? schemeTag(start.redirectUri) + randomToken() : randomToken();
}

function webErrorPage(env: Env): string {
  return `${env.WEB_ORIGIN}/auth/auth-code-error`;
}

function invalidStatePage(env: Env, state: string): string {
  return mobileCallbacks(env).find((callback) => state.startsWith(schemeTag(callback))) ?? webErrorPage(env);
}

function googleRedirectUri(c: Context<AppEnv>): string {
  return new URL("/v1/auth/google/callback", c.req.url).toString();
}

function parseStart(c: Context<AppEnv>, codeVerifier: string): OAuthState | null {
  const nextPath = safeNext(c.req.query("next"));
  const platform = c.req.query("platform");
  if (platform === "web") return { platform, codeVerifier, redirectUri: c.env.WEB_ORIGIN, nextPath };
  if (platform !== "mobile") return null;
  const redirectUri = text(c.req.query("redirect_uri"));
  const clientCodeChallenge = text(c.req.query("code_challenge"));
  if (!mobileCallbacks(c.env).includes(redirectUri) || !CODE_CHALLENGE.test(clientCodeChallenge)) return null;
  return { platform, codeVerifier, redirectUri, nextPath, clientCodeChallenge };
}

function refreshTokenFrom(c: Context<AppEnv>, body: Body): { token: string; fromCookie: boolean } | Response {
  if (text(body.refresh_token)) return { token: text(body.refresh_token), fromCookie: false };
  const cookie = getCookie(c, REFRESH_COOKIE, "host");
  if (!cookie) return c.json({ error: "invalid_grant" }, 401);
  if (c.req.header("origin") !== c.env.WEB_ORIGIN) return c.json({ error: "forbidden_origin" }, 403);
  return { token: cookie, fromCookie: true };
}

function renewalCodesFrom(body: Body): string[] {
  return [text(body.renewal_code), text(body.previous_renewal_code)].filter((code) => /^[A-Za-z0-9_-]{16,128}$/.test(code));
}

function setRefreshCookie(c: Context<AppEnv>, refreshToken: string): void {
  setCookie(c, REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: "Lax",
    maxAge: SESSION_TTL_MS / 1000,
    prefix: "host",
  });
}

function clearRefreshCookie(c: Context<AppEnv>): void {
  deleteCookie(c, REFRESH_COOKIE, { prefix: "host" });
}

async function tokenBody(env: Env, session: SessionUser, now: number) {
  return {
    access_token: await issueAccessToken(env, session, Math.floor(now / 1000)),
    token_type: "bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    user: { id: session.userId, email: session.email },
  };
}

export function authRoutes({ google, fetch, email, now }: AuthDeps) {
  const auth = new Hono<AppEnv>();
  const anonymous = edgeLimit("ANON_LIMITER", clientIp);

  auth.get("/google/start", anonymous, async (c) => {
    const codeVerifier = randomToken();
    const start = parseStart(c, codeVerifier);
    if (!start) return c.json({ error: "invalid_request" }, 400);
    const state = newState(start);
    await saveOAuthState(c.env.OPS_DB, state, start, now() + STATE_TTL_MS);
    if (start.platform === "web") {
      setCookie(c, STATE_COOKIE, state, { httpOnly: true, sameSite: "Lax", maxAge: STATE_TTL_MS / 1000, prefix: "host" });
    }
    const url = authorizationUrl({
      clientId: c.env.GOOGLE_CLIENT_ID,
      redirectUri: googleRedirectUri(c),
      state,
      codeChallenge: await sha256(codeVerifier),
    });
    return c.redirect(url, 302);
  });

  auth.get("/google/callback", anonymous, async (c) => {
    const stateParam = text(c.req.query("state"));
    const state = await takeOAuthState(c.env.OPS_DB, stateParam, now());
    if (!state || (state.platform === "web" && getCookie(c, STATE_COOKIE, "host") !== stateParam)) {
      return c.redirect(withParams(invalidStatePage(c.env, stateParam), { error: "invalid_state" }), 302);
    }
    if (state.platform === "web") deleteCookie(c, STATE_COOKIE, { prefix: "host" });
    const fail = (error: string) =>
      c.redirect(withParams(state.platform === "web" ? webErrorPage(c.env) : state.redirectUri, { error }), 302);

    const code = c.req.query("code");
    if (!code) return fail("access_denied");
    const profile = await exchangeCode(google, {
      clientId: c.env.GOOGLE_CLIENT_ID,
      clientSecret: c.env.GOOGLE_CLIENT_SECRET,
      redirectUri: googleRedirectUri(c),
      code,
      codeVerifier: state.codeVerifier,
    }).catch((error: unknown) => {
      console.error("google sign-in failed", error);
      return null;
    });
    if (!profile) return fail("google_failed");
    const identity = await resolveIdentity(c.env.OPS_DB, profile, now());
    if (!identity) return fail("identity_conflict");
    const account = await ensureProfile(c.env, fetch, { userId: identity.userId, name: profile.name, avatarUrl: profile.picture }, now());
    if (account.kind === "deleted") return fail("account_deleted");
    if (account.kind === "failed") return fail("profile_unavailable");

    const userAgent = c.req.header("user-agent") ?? null;
    if (state.platform === "web") {
      setRefreshCookie(c, (await createSession(c.env.OPS_DB, identity.userId, userAgent, now())).refreshToken);
      return c.redirect(`${state.redirectUri}${state.nextPath}`, 302);
    }
    const exchange = randomToken();
    await saveExchangeCode(
      c.env.OPS_DB,
      exchange,
      { userId: identity.userId, clientCodeChallenge: state.clientCodeChallenge, userAgent },
      now() + EXCHANGE_CODE_TTL_MS,
    );
    return c.redirect(withParams(state.redirectUri, { code: exchange, next: state.nextPath }), 302);
  });

  auth.post("/exchange", anonymous, async (c) => {
    const body = await readBody(c);
    const code = text(body.code);
    const redeemed = code ? await redeemExchangeCode(c.env.OPS_DB, code, text(body.code_verifier), now()) : null;
    if (!redeemed) return c.json({ error: "invalid_grant" }, 400);
    return c.json({ ...(await tokenBody(c.env, redeemed.session, now())), refresh_token: redeemed.refreshToken });
  });

  auth.get("/methods", anonymous, (c) => c.json({ methods: email(c.env) ? ["google", "email_code"] : ["google"] }));

  auth.post("/email/start", anonymous, async (c) => {
    const send = email(c.env);
    if (!send) return c.json({ error: "not_configured" }, 503);
    const address = normalizeEmail(text((await readBody(c)).email));
    if (!isEmailAddress(address)) return c.json({ error: "invalid_email" }, 400);
    for (const [bucket, key] of [["email_code_ip", clientIp(c)], ["email_code_minute", address], ["email_code_hour", address]] as const) {
      const verdict = await hitBucket(c.env, bucket, key);
      if (!verdict.allowed) return tooManyRequests(c, verdict.retryAfterSeconds);
    }
    const { code, hasAccount } = await issueEmailCode(c.env, address, now());
    if (hasAccount) afterResponse(c, () => send({ to: address, ...emailCodeMessage(code) }));
    return c.json({ ok: true }, 202);
  });

  auth.post("/email/verify", anonymous, async (c) => {
    if (!email(c.env)) return c.json({ error: "not_configured" }, 503);
    const body = await readBody(c);
    const { platform } = body;
    if (platform !== "web" && platform !== "mobile") return c.json({ error: "invalid_request" }, 400);
    if (platform === "web" && c.req.header("origin") !== c.env.WEB_ORIGIN) return c.json({ error: "forbidden_origin" }, 403);
    const member = await redeemEmailCode(c.env, normalizeEmail(text(body.email)), text(body.code), now());
    if (!member) return c.json({ error: "invalid_code" }, 401);
    const account = await ensureProfile(c.env, fetch, member, now());
    if (account.kind === "deleted") return c.json({ error: "account_deleted" }, 403);
    if (account.kind === "failed") return c.json({ error: "profile_unavailable" }, 502);
    const { sessionId, refreshToken } = await createSession(c.env.OPS_DB, member.userId, c.req.header("user-agent") ?? null, now());
    const tokens = await tokenBody(c.env, { sessionId, userId: member.userId, email: member.email }, now());
    if (platform === "mobile") return c.json({ ...tokens, refresh_token: refreshToken });
    setRefreshCookie(c, refreshToken);
    return c.json(tokens);
  });

  auth.post("/refresh", anonymous, async (c) => {
    const body = await readBody(c);
    const source = refreshTokenFrom(c, body);
    if (source instanceof Response) return source;
    const outcome = await rotateRefreshToken(c.env, source.token, renewalCodesFrom(body), now());
    if (outcome.kind === "invalid" || outcome.kind === "reused") {
      if (source.fromCookie) clearRefreshCookie(c);
      return c.json({ error: outcome.kind === "reused" ? "refresh_token_reused" : "invalid_grant" }, 401);
    }
    const tokens = await tokenBody(c.env, outcome.session, now());
    if (outcome.kind === "grace") return c.json(tokens);
    if (!source.fromCookie) return c.json({ ...tokens, refresh_token: outcome.refreshToken });
    setRefreshCookie(c, outcome.refreshToken);
    return c.json({ ...tokens, rotated: true });
  });

  auth.post("/logout", anonymous, async (c) => {
    const body = await readBody(c);
    const scope = LOGOUT_SCOPES.find((known) => known === (body.scope ?? "current"));
    if (!scope) return c.json({ error: "invalid_request" }, 400);
    const source = refreshTokenFrom(c, body);
    if (source instanceof Response) return source;
    const revoked = await revokeSessions(c.env, source.token, renewalCodesFrom(body), scope, now());
    if (source.fromCookie && (!revoked || scope !== "others")) clearRefreshCookie(c);
    if (!revoked) return c.json({ error: "invalid_grant" }, 401);
    afterResponse(c, () => disconnectRealtime(c.env, scope, revoked, now()));
    return c.body(null, 204);
  });

  auth.post("/delete-account", requireUser(now), edgeLimit("READ_LIMITER", (c) => c.get("user").userId), async (c) => {
    if (getCookie(c, REFRESH_COOKIE, "host") && c.req.header("origin") !== c.env.WEB_ORIGIN) return c.json({ error: "forbidden_origin" }, 403);
    const user = c.get("user");
    if (!(await hasActiveSession(c.env.OPS_DB, user.userId, user.sessionId, now()))) return c.json({ error: "unauthorized" }, 401);
    const service = await serviceDatabase(c.env, fetch, now());
    if (!service) return c.json({ error: "not_configured" }, 503);
    const result = await service.rpc("delete_user_account_data", { p_user_id: user.userId }).catch((error: unknown) => {
      console.error("delete_user_account_data failed", error);
      return null;
    });
    if (!result) return c.json({ error: "upstream_unavailable" }, 502);
    if (!result.ok) return Response.json(result.body ?? { error: "upstream_refused" }, { status: result.status });
    const report = rowsOf(result.body)[0];
    if (!ACCOUNT_OUTCOMES.has(report?.outcome)) return c.json({ error: "upstream_invalid" }, 502);
    const deletedAt = now();
    await c.env.OPS_DB.batch([...forgetUser(c.env.OPS_DB, user.userId), ...stopUserPush(c.env.OPS_DB, user.userId, deletedAt)]);
    clearRefreshCookie(c);
    afterResponse(c, () => disconnectRealtime(c.env, "all", user, deletedAt));
    return c.json({ user_id: user.userId, outcome: report?.outcome, ...(Array.isArray(report?.kept_for) ? { kept_for: report.kept_for } : {}) });
  });

  auth.get("/me", requireUser(now), edgeLimit("READ_LIMITER", (c) => c.get("user").userId), (c) => {
    const user = c.get("user");
    return c.json({ user_id: user.userId, email: user.email, session_id: user.sessionId });
  });

  return auth;
}
