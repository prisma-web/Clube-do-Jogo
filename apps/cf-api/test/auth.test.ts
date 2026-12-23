import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it, mock } from "node:test";
import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import { purgeExpired, REFRESH_REPEAT_MS, REFRESH_REUSE_GRACE_MS } from "../src/auth/store";
import { createHarness, GOOGLE_CLIENT_ID, idToken, MOBILE_CALLBACK, WEB_ORIGIN } from "./harness";

const ana = { sub: "google-ana", email: "Ana@Example.com", name: "Ana", picture: "https://img.test/ana.png" };
const legacyId = "2f1f3c3e-0000-4000-8000-000000000001";
const bruno = { sub: "google-bruno", email: "bruno@example.com" };
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const WEB_ERROR_PAGE = `${WEB_ORIGIN}/auth/auth-code-error`;
const mobileStart = { platform: "mobile", redirect_uri: MOBILE_CALLBACK, code_challenge: challenge, next: "/c/clube" };

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; user: { id: string; email: string } };

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function preloadLegacy(h: ReturnType<typeof createHarness>, email: string, legacyLinkAllowed = 1) {
  h.sqlite
    .prepare(
      "INSERT INTO auth_identities (user_id, email_norm, display_name, created_at, legacy_link_allowed) VALUES (?, ?, 'Ana Legada', '2025-01-01T00:00:00.000Z', ?)",
    )
    .run(legacyId, email, legacyLinkAllowed);
}

function activeSessions(h: ReturnType<typeof createHarness>) {
  return h.sqlite.prepare("SELECT count(*) AS n FROM auth_sessions WHERE revoked_at IS NULL").get()?.n;
}

const CODE = "renewal-code-of-this-device";

function webCookie(refreshToken: string, origin: string | null = WEB_ORIGIN): Record<string, string> {
  return origin === null ? { cookie: `__Host-refresh_token=${refreshToken}` } : { cookie: `__Host-refresh_token=${refreshToken}`, origin };
}

describe("JWKS", () => {
  it("serves the current and previous public keys with an hour of caching", async () => {
    const h = createHarness();
    const response = await h.request("/.well-known/jwks.json");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=3600");
    const { keys } = await json<{ keys: Record<string, string>[] }>(response);
    assert.deepEqual(keys.map((key) => key.kid), ["current", "previous"]);
    for (const key of keys) {
      assert.equal(key.d, undefined);
      assert.equal(key.alg, "ES256");
    }
  });
});

describe("GET /v1/auth/google/start", () => {
  it("redirects to Google with PKCE S256, the account picker and a single callback URL", async () => {
    const h = createHarness();
    const { response, location } = await h.start({ platform: "web", next: "/c/clube" });
    assert.equal(response.status, 302);
    assert.equal(location.origin + location.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(location.searchParams.get("client_id"), GOOGLE_CLIENT_ID);
    assert.equal(location.searchParams.get("redirect_uri"), "https://api.test/v1/auth/google/callback");
    assert.equal(location.searchParams.get("scope"), "openid email profile");
    assert.equal(location.searchParams.get("prompt"), "select_account");
    assert.equal(location.searchParams.get("code_challenge_method"), "S256");
    assert.match(location.searchParams.get("code_challenge") ?? "", /^[A-Za-z0-9_-]{43}$/);
  });

  it("rejects an unknown platform, an app callback outside MOBILE_SCHEMES and a missing app code challenge", async () => {
    const h = createHarness();
    for (const query of [
      { platform: "desktop" },
      { ...mobileStart, redirect_uri: "evil://auth/callback" },
      { ...mobileStart, code_challenge: "short" },
    ]) {
      assert.equal((await h.start(query)).response.status, 400);
    }
  });

  it("is limited per client IP by ANON_LIMITER", async () => {
    const h = createHarness();
    h.blocked.add("ANON_LIMITER");
    const response = await h.request("/v1/auth/google/start?platform=web", { headers: { "cf-connecting-ip": "203.0.113.9" } });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "60");
    assert.deepEqual(h.limiterKeys.ANON_LIMITER, ["203.0.113.9"]);
  });
});

describe("GET /v1/auth/google/callback", () => {
  it("sends Google the verifier that matches the challenge and signs the web user in with a host-only cookie", async () => {
    const h = createHarness();
    const started = await h.start({ platform: "web", next: "/c/clube?aba=votos" });
    h.google.nextIdToken = () => idToken(ana);
    const response = await h.callback(started, "code=google-code");

    const sent = h.google.tokenRequests[0];
    assert.equal(sent.get("code"), "google-code");
    assert.equal(sent.get("redirect_uri"), "https://api.test/v1/auth/google/callback");
    assert.equal(createHash("sha256").update(sent.get("code_verifier") ?? "").digest("base64url"), started.location.searchParams.get("code_challenge"));

    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), `${WEB_ORIGIN}/c/clube?aba=votos`);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith("__Host-refresh_token=")) ?? "";
    assert.match(cookie, /^__Host-refresh_token=[A-Za-z0-9_-]{43};/);
    for (const attribute of ["Path=/", "HttpOnly", "Secure", "SameSite=Lax", "Max-Age=2592000"]) assert.ok(cookie.includes(attribute), attribute);
  });

  it("sends the user back to a relative path only", async () => {
    const h = createHarness();
    for (const next of ["//evil.test/x", "https://evil.test", "/\\evil.test"]) {
      const { response } = await h.signInWeb(bruno, next);
      assert.equal(response.headers.get("location"), `${WEB_ORIGIN}/inicio`);
    }
  });

  const sessionsOpened = (h: ReturnType<typeof createHarness>) => h.sqlite.prepare("SELECT count(*) AS n FROM auth_sessions").get()?.n;
  const codesIssued = (h: ReturnType<typeof createHarness>) => h.sqlite.prepare("SELECT count(*) AS n FROM auth_exchange_codes").get()?.n;

  function assertInvalidState(response: Response, page: string) {
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), `${page}?error=invalid_state`);
    assert.equal(response.headers.get("set-cookie"), null);
  }

  it("accepts each web state once and only for ten minutes, then sends the member to the web error page", async () => {
    const h = createHarness();
    const first = await h.start({ platform: "web" });
    h.google.nextIdToken = () => idToken(ana);
    assert.equal((await h.callback(first, "code=c")).headers.get("location"), `${WEB_ORIGIN}/inicio`);
    assertInvalidState(await h.callback(first, "code=c"), WEB_ERROR_PAGE);

    const second = await h.start({ platform: "web" });
    h.advance(10 * 60 * 1000 + 1);
    assertInvalidState(await h.callback(second, "code=c"), WEB_ERROR_PAGE);
    assert.equal(h.google.tokenRequests.length, 1);
    assert.equal(sessionsOpened(h), 1);
  });

  it("refuses a web callback in a browser that did not start the sign-in", async () => {
    const h = createHarness();
    const attacker = await h.start({ platform: "web" });
    const victim = await h.start({ platform: "web" });
    h.google.nextIdToken = () => idToken(ana);
    assertInvalidState(await h.callback({ ...attacker, stateCookie: "" }, "code=c"), WEB_ERROR_PAGE);
    const another = await h.start({ platform: "web" });
    assertInvalidState(await h.callback({ ...another, stateCookie: victim.stateCookie }, "code=c"), WEB_ERROR_PAGE);
    assert.equal(h.google.tokenRequests.length, 0);
    assert.equal(sessionsOpened(h), 0);
    assert.equal((await h.callback(victim, "code=c")).headers.get("location"), `${WEB_ORIGIN}/inicio`);
  });

  it("returns a reused, expired or purged app state to the app that started it, without a code", async () => {
    for (const scheme of ["clubedojogo", "clubedojogo-next"]) {
      const h = createHarness();
      const redirect = `${scheme}://auth/callback`;
      const query = { ...mobileStart, redirect_uri: redirect };
      h.google.nextIdToken = () => idToken(ana);
      const used = await h.start(query);
      assert.match((await h.callback(used, "code=c")).headers.get("location") ?? "", new RegExp(`^${redirect}\\?code=`));
      assertInvalidState(await h.callback(used, "code=c"), redirect);

      const expired = await h.start(query);
      const purged = await h.start(query);
      h.advance(10 * 60 * 1000 + 1);
      assertInvalidState(await h.callback(expired, "code=c"), redirect);
      await purgeExpired(h.env.OPS_DB, h.now());
      assertInvalidState(await h.callback(purged, "code=c"), redirect);
      assert.equal(h.google.tokenRequests.length, 1);
      assert.equal(codesIssued(h), 0);
      assert.equal(sessionsOpened(h), 0);
    }
  });

  it("sends a missing, unknown or forged state to the web error page and never outside MOBILE_SCHEMES", async () => {
    const h = createHarness();
    h.google.nextIdToken = () => idToken(ana);
    assertInvalidState(await h.request("/v1/auth/google/callback?code=c"), WEB_ERROR_PAGE);
    for (const state of ["unknown", "evil.abc", "https://evil.test", "clubedojogo", "clubedojogo-nextabc"]) {
      assertInvalidState(await h.callback({ state: encodeURIComponent(state), stateCookie: `__Host-oauth_state=${state}` }, "code=c"), WEB_ERROR_PAGE);
    }
    assertInvalidState(await h.callback({ state: "clubedojogo.forged", stateCookie: "" }, "code=c"), "clubedojogo://auth/callback");
    assert.equal(h.google.tokenRequests.length, 0);
    assert.equal(sessionsOpened(h), 0);
    assert.equal(codesIssued(h), 0);
  });

  it("refuses id_tokens that are unverified, signed by another key, issued to another client or missing claims", async () => {
    const h = createHarness();
    const logged = mock.method(console, "error", () => {});
    const tokens = [
      () => idToken({ ...ana, email_verified: false }),
      () => idToken(ana, { signedBy: "stranger" }),
      () => idToken(ana, { audience: "another-client" }),
      () => idToken(ana, { audience: [GOOGLE_CLIENT_ID, "another-client"] }),
      () => idToken(ana, { expires: false }),
      () => idToken({ ...ana, sub: " " }),
      () => idToken({ ...ana, email: " " }),
    ];
    for (const token of tokens) {
      const started = await h.start(mobileStart);
      h.google.nextIdToken = token;
      const response = await h.callback(started, "code=c");
      assert.equal(response.headers.get("location"), `${MOBILE_CALLBACK}?error=google_failed`);
    }
    assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM auth_sessions").get()?.n, 0);
    assert.equal(logged.mock.callCount(), tokens.length);
    logged.mock.restore();
  });

  it("sends a denied consent to the web error page", async () => {
    const h = createHarness();
    const response = await h.callback(await h.start({ platform: "web" }), "error=access_denied");
    assert.equal(response.headers.get("location"), `${WEB_ORIGIN}/auth/auth-code-error?error=access_denied`);
  });
});

describe("identity resolution", () => {
  it("links a preloaded Supabase user by normalized Gmail address once, then finds them by Google sub", async () => {
    const h = createHarness();
    preloadLegacy(h, "ana@gmail.com");

    const first = await h.post("/v1/auth/refresh", { refresh_token: (await h.signInWeb({ ...ana, email: "Ana@Gmail.com" })).refreshToken });
    assert.equal((await json<TokenResponse>(first)).user.id, legacyId);
    const second = await h.post("/v1/auth/refresh", { refresh_token: (await h.signInWeb({ ...ana, email: "ana.nova@gmail.com" })).refreshToken });
    assert.deepEqual((await json<TokenResponse>(second)).user, { id: legacyId, email: "ana@gmail.com" });

    const row = h.sqlite.prepare("SELECT google_sub, display_name, linked_at, legacy_link_allowed FROM auth_identities WHERE user_id = ?").get(legacyId);
    assert.deepEqual({ ...row }, { google_sub: ana.sub, display_name: "Ana Legada", linked_at: "2026-12-13T12:00:00.000Z", legacy_link_allowed: 0 });
  });

  it("links a preloaded Workspace user when Google's hd claim vouches for the email domain", async () => {
    const h = createHarness();
    preloadLegacy(h, "ana@clube.test");
    const response = await h.post("/v1/auth/refresh", {
      refresh_token: (await h.signInWeb({ ...ana, email: "ana@clube.test", hd: "Clube.test" })).refreshToken,
    });
    assert.equal((await json<TokenResponse>(response)).user.id, legacyId);
  });

  it("refuses to link a preloaded user when Google does not vouch for the email domain", async () => {
    for (const user of [{ ...ana, email: "ana@example.com" }, { ...ana, email: "ana@example.com", hd: "other.test" }]) {
      const h = createHarness();
      preloadLegacy(h, "ana@example.com");
      const response = await h.signIn(user, mobileStart);
      assert.equal(response.headers.get("location"), `${MOBILE_CALLBACK}?error=identity_conflict`);
      assert.equal(h.sqlite.prepare("SELECT google_sub FROM auth_identities WHERE user_id = ?").get(legacyId)?.google_sub, null);
    }
  });

  it("refuses to link an unlinked row that was not opted in for legacy linking", async () => {
    const h = createHarness();
    preloadLegacy(h, "ana@gmail.com", 0);
    const response = await h.signIn({ ...ana, email: "ana@gmail.com" }, mobileStart);
    assert.equal(response.headers.get("location"), `${MOBILE_CALLBACK}?error=identity_conflict`);
    assert.equal(h.sqlite.prepare("SELECT google_sub FROM auth_identities WHERE user_id = ?").get(legacyId)?.google_sub, null);
  });

  it("creates a UUID v4 identity for a new email", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(bruno);
    const { user } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    assert.match(user.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(user.email, "bruno@example.com");
  });

  it("refuses an email already linked to a different Google account", async () => {
    const h = createHarness();
    await h.signInWeb(bruno);
    const response = await h.signIn({ sub: "google-other", email: "BRUNO@example.com" }, mobileStart);
    assert.equal(response.headers.get("location"), `${MOBILE_CALLBACK}?error=identity_conflict`);
  });
});

describe("app sign-in", () => {
  async function appCode(h: ReturnType<typeof createHarness>) {
    const response = await h.signIn(ana, mobileStart);
    const location = new URL(response.headers.get("location") ?? "");
    assert.equal(`${location.protocol}//${location.host}${location.pathname}`, MOBILE_CALLBACK);
    assert.deepEqual([...location.searchParams.keys()].sort(), ["code", "next"]);
    assert.equal(location.searchParams.get("next"), "/c/clube");
    assert.equal(response.headers.get("set-cookie"), null);
    return location.searchParams.get("code") ?? "";
  }

  it("redeems the deep-link code once, with the app's PKCE verifier, for both tokens", async () => {
    const h = createHarness();
    const code = await appCode(h);
    const response = await h.post("/v1/auth/exchange", { code, code_verifier: verifier });
    assert.equal(response.status, 200);
    const body = await json<TokenResponse>(response);
    assert.equal(body.expires_in, 900);
    assert.equal(body.user.email, "ana@example.com");
    assert.match(body.refresh_token ?? "", /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await h.post("/v1/auth/exchange", { code, code_verifier: verifier })).status, 400);
  });

  it("opens the session only on redemption and never writes the refresh token to D1", async () => {
    const h = createHarness();
    const code = await appCode(h);
    assert.equal(activeSessions(h), 0);
    const { refresh_token } = await json<TokenResponse>(await h.post("/v1/auth/exchange", { code, code_verifier: verifier }));
    assert.equal(activeSessions(h), 1);
    const tables = h.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    const stored = JSON.stringify(tables.map(({ name }) => h.sqlite.prepare(`SELECT * FROM ${String(name)}`).all()));
    assert.ok(refresh_token && !stored.includes(refresh_token));
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token })).status, 200);
  });

  it("burns a code presented with the wrong verifier without opening a session", async () => {
    const h = createHarness();
    const code = await appCode(h);
    assert.equal((await h.post("/v1/auth/exchange", { code, code_verifier: "w".repeat(43) })).status, 400);
    assert.equal((await h.post("/v1/auth/exchange", { code, code_verifier: verifier })).status, 400);
    assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM auth_sessions").get()?.n, 0);
  });

  it("expires an unredeemed code after a minute", async () => {
    const h = createHarness();
    const code = await appCode(h);
    h.advance(60_001);
    assert.equal((await h.post("/v1/auth/exchange", { code, code_verifier: verifier })).status, 400);
  });
});

describe("access tokens", () => {
  it("are ES256 JWTs for the Neon Data API that /me accepts", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { access_token } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));

    const jwks = await json<{ keys: [] }>(await h.request("/.well-known/jwks.json"));
    const { payload, protectedHeader } = await jwtVerify(access_token, createLocalJWKSet(jwks), {
      issuer: "https://api.test",
      audience: "authenticated",
      currentDate: new Date("2026-12-13T12:00:00Z"),
    });
    assert.deepEqual(protectedHeader, { alg: "ES256", typ: "JWT", kid: "current" });
    assert.equal(payload.role, "authenticated");
    assert.equal(payload.email, "ana@example.com");
    assert.equal((payload.exp ?? 0) - (payload.iat ?? 0), 900);
    assert.equal(typeof payload.session_id, "string");
    assert.equal(payload.session_id, payload.sid);

    const me = await h.request("/v1/auth/me", { headers: { authorization: `Bearer ${access_token}` } });
    assert.deepEqual(await me.json(), { user_id: payload.sub, email: "ana@example.com", session_id: payload.sid });
    assert.deepEqual(h.limiterKeys.READ_LIMITER, [payload.sub]);
  });

  it("are checked by /me against the injected clock, not the wall clock", async () => {
    const h = createHarness("2020-01-01T00:00:00Z");
    const { refreshToken } = await h.signInWeb(ana);
    const { access_token } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    const me = () => h.request("/v1/auth/me", { headers: { authorization: `Bearer ${access_token}` } });
    assert.equal((await me()).status, 200);
    h.advance(900_001);
    assert.equal((await me()).status, 401);
  });

  it("are refused by /me when missing, tampered or signed by an unknown key", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { access_token } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    const [header, payload] = access_token.split(".");
    const forged = await idToken(ana);
    assert.equal(decodeProtectedHeader(forged).alg, "RS256");
    for (const authorization of ["", `Bearer ${header}.${payload}.AAAA`, `Bearer ${forged}`]) {
      assert.equal((await h.request("/v1/auth/me", { headers: { authorization } })).status, 401);
    }
  });
});

describe("POST /v1/auth/refresh", () => {
  it("rotates the cookie for the web without putting the refresh token in the body", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const response = await h.post("/v1/auth/refresh", undefined, webCookie(refreshToken));
    assert.equal(response.status, 200);
    assert.equal((await json<TokenResponse>(response)).refresh_token, undefined);
    const rotated = /__Host-refresh_token=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
    assert.ok(rotated && rotated !== refreshToken);
  });

  const cookieIn = (reply: Response) => /__Host-refresh_token=([^;]+)/.exec(reply.headers.get("set-cookie") ?? "")?.[1];

  it("hands the next token to one of two tabs that ask together and gives the other only the access", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const replies = await Promise.all([1, 2].map(() => h.post("/v1/auth/refresh", undefined, webCookie(refreshToken))));
    assert.deepEqual(replies.map((reply) => reply.status), [200, 200]);
    assert.equal(replies.map(cookieIn).filter(Boolean).length, 1);
    for (const reply of replies) assert.ok((await json<TokenResponse>(reply)).access_token);
  });

  it("keeps the session when a tab's reply arrives after the other tab moved on", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    let jar = refreshToken;
    const send = async (token = jar) => cookieIn(await h.post("/v1/auth/refresh", undefined, webCookie(token)));
    const first = await send();
    const late = await send(refreshToken);
    jar = first ?? jar;
    jar = (await send()) ?? jar;
    jar = (await send()) ?? jar;
    jar = late ?? jar;
    h.advance(14 * 60_000);
    assert.equal((await h.post("/v1/auth/refresh", undefined, webCookie(jar))).status, 200);
    assert.equal(activeSessions(h), 1);
  });

  it("counts the minute of a client that repeats its code from the first use of the next token, not from the rotation", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: next } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE }));
    h.advance(14 * 60_000);
    await h.post("/v1/auth/refresh", { refresh_token: next });
    h.advance(30_000);
    const delayed = await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE });
    assert.equal(delayed.status, 200);
    assert.equal((await json<TokenResponse>(delayed)).refresh_token, undefined);
    assert.equal(activeSessions(h), 1);
  });

  it("opens the account of a client that lost the reply and asks again at once, then hands it the next token", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken));
    h.advance(8_000);
    const soon = await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken));
    assert.equal(soon.status, 200);
    assert.ok((await json<TokenResponse>(soon)).access_token);
    assert.equal(cookieIn(soon), undefined);
    h.advance(14 * 60_000);
    const later = cookieIn(await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken)));
    assert.ok(later && later !== refreshToken);
    assert.equal((await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(later))).status, 200);
  });

  for (const away of [REFRESH_REPEAT_MS, 24 * 60 * 60 * 1000]) {
    it(`keeps the session of a client that lost the reply and asks again ${away / 1000} s later`, async () => {
      const h = createHarness();
      const { refreshToken } = await h.signInWeb(ana);
      await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken));
      h.advance(away);
      const retried = await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken));
      assert.equal(retried.status, 200);
      const recovered = cookieIn(retried);
      assert.ok(recovered && recovered !== refreshToken);
      h.advance(14 * 60_000);
      assert.equal((await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(recovered))).status, 200);
      assert.equal(activeSessions(h), 1);
    });
  }

  it("lets a racing tab through for a minute even after the next token was used", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: next } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE }));
    await h.post("/v1/auth/refresh", { refresh_token: next });
    h.advance(REFRESH_REPEAT_MS - 1);
    const racing = await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE });
    assert.equal(racing.status, 200);
    assert.equal((await json<TokenResponse>(racing)).refresh_token, undefined);
  });

  it("revokes the whole session when an old token comes back after its successor was used", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: next } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    const { refresh_token: current } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: next }));
    h.advance(REFRESH_REUSE_GRACE_MS);
    const reused = await h.post("/v1/auth/refresh", { refresh_token: refreshToken });
    assert.equal(reused.status, 401);
    assert.deepEqual(await reused.json(), { error: "refresh_token_reused" });
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: current })).status, 401);
  });

  it("keeps both tabs when one recovers a lost reply and the other still sends the old token", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE });
    h.advance(60_000);
    const { refresh_token: next } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE }));
    const { refresh_token: current } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: next }));
    h.advance(1_000);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE })).status, 200);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: current })).status, 200);
  });

  describe("a copied token", () => {
    const pair = async () => {
      const h = createHarness();
      const { refreshToken } = await h.signInWeb(ana);
      const renew = async (token: string, codes: Record<string, string>) => {
        const reply = await h.post("/v1/auth/refresh", { refresh_token: token, ...codes });
        return { status: reply.status, token: (await json<TokenResponse>(reply)).refresh_token ?? token };
      };
      return { h, refreshToken, renew };
    };

    for (const [who, codes] of [["without a code", {}], ["with a code of its own", { renewal_code: "renewal-code-of-the-thief" }]] as const) {
      it(`ends the session when the member renews first and the copy comes ${who}`, async () => {
        const { h, refreshToken, renew } = await pair();
        const member = await renew(refreshToken, { renewal_code: CODE });
        h.advance(REFRESH_REUSE_GRACE_MS);
        assert.equal((await renew(refreshToken, codes)).status, 401);
        assert.equal((await renew(member.token, { renewal_code: "renewal-code-number-two" })).status, 401);
        assert.equal(activeSessions(h), 0);
      });

      it(`ends the session when the copy renews first ${who}`, async () => {
        const { h, refreshToken, renew } = await pair();
        const thief = await renew(refreshToken, codes);
        assert.notEqual(thief.token, refreshToken);
        h.advance(REFRESH_REUSE_GRACE_MS);
        assert.equal((await renew(refreshToken, { renewal_code: CODE })).status, 401);
        assert.equal((await renew(thief.token, codes)).status, 401);
        assert.equal(activeSessions(h), 0);
      });
    }

    it("ends the session of a client without codes as before", async () => {
      const { h, refreshToken, renew } = await pair();
      await renew(refreshToken, {});
      h.advance(REFRESH_REUSE_GRACE_MS);
      assert.equal((await renew(refreshToken, {})).status, 401);
      assert.equal(activeSessions(h), 0);
    });

    for (const [who, codes] of [["without a code", {}], ["with a code of its own", { renewal_code: "renewal-code-of-the-thief" }]] as const) {
      it(`ends the session when the copy comes ${who} right after the next token was used`, async () => {
        const { h, refreshToken, renew } = await pair();
        const member = await renew(refreshToken, { renewal_code: CODE });
        h.advance(14 * 60_000);
        await renew(member.token, { renewal_code: "renewal-code-number-two" });
        assert.equal((await renew(refreshToken, codes)).status, 401);
        assert.equal(activeSessions(h), 0);
      });
    }

    it("ends the session when even the code that replaced the token comes a minute after the next one was used", async () => {
      const { h, refreshToken, renew } = await pair();
      const member = await renew(refreshToken, { renewal_code: CODE });
      await renew(member.token, { renewal_code: "renewal-code-number-two" });
      h.advance(REFRESH_REPEAT_MS);
      assert.equal((await renew(refreshToken, { renewal_code: CODE })).status, 401);
      assert.equal(activeSessions(h), 0);
    });

    it("ends the session when the copy comes without the code right after the member recovers a lost reply", async () => {
      const { h, refreshToken, renew } = await pair();
      await renew(refreshToken, { renewal_code: CODE });
      h.advance(24 * 60 * 60_000);
      await renew(refreshToken, { renewal_code: CODE });
      h.advance(REFRESH_REUSE_GRACE_MS - 1);
      assert.equal((await renew(refreshToken, {})).status, 401);
      assert.equal(activeSessions(h), 0);
    });

    it("ends the session when the copy renews with the code the member used before", async () => {
      const { h, refreshToken, renew } = await pair();
      const member = await renew(refreshToken, { renewal_code: CODE });
      h.advance(REFRESH_REPEAT_MS);
      const thief = await renew(member.token, { renewal_code: CODE });
      assert.notEqual(thief.token, member.token);
      h.advance(REFRESH_REUSE_GRACE_MS);
      assert.equal((await renew(member.token, { renewal_code: "renewal-code-number-two", previous_renewal_code: CODE })).status, 401);
      assert.equal(activeSessions(h), 0);
    });

    it("does not take a malformed code for a code", async () => {
      const { h, refreshToken, renew } = await pair();
      await renew(refreshToken, { renewal_code: "x" });
      h.advance(REFRESH_REUSE_GRACE_MS);
      assert.equal((await renew(refreshToken, { renewal_code: "x" })).status, 401);
    });
  });

  it("does not renew again for a tab that sends the new cookie with the code that made it", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const next = cookieIn(await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken)))!;
    const crossed = await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(next));
    assert.equal(crossed.status, 200);
    assert.equal(cookieIn(crossed), undefined);
    assert.ok((await json<TokenResponse>(crossed)).access_token);
    h.advance(REFRESH_REPEAT_MS);
    const renewed = cookieIn(await h.post("/v1/auth/refresh", { renewal_code: "renewal-code-number-two" }, webCookie(next)));
    assert.ok(renewed && renewed !== next);
    assert.equal(activeSessions(h), 1);
  });

  it("keeps the session when that tab's request arrives after the new cookie was renewed too", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const next = cookieIn(await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken)))!;
    await h.post("/v1/auth/refresh", { renewal_code: "renewal-code-number-two" }, webCookie(next));
    h.advance(29_000);
    assert.equal((await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(next))).status, 200);
    assert.equal(activeSessions(h), 1);
  });

  it("renews with a used code that was never cleared, once the minute has passed", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    let token = refreshToken;
    for (let turn = 0; turn < 3; turn += 1) {
      const next = cookieIn(await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(token)));
      assert.ok(next && next !== token);
      token = next;
      h.advance(REFRESH_REPEAT_MS);
    }
    assert.equal(activeSessions(h), 1);
  });

  it("tells the web whether the cookie changed", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const rotated = async () => (await json<{ rotated?: boolean }>(await h.post("/v1/auth/refresh", { renewal_code: CODE }, webCookie(refreshToken)))).rotated;
    assert.equal(await rotated(), true);
    assert.equal(await rotated(), undefined);
  });

  it("does not reopen a signed-out session for the token before the last one", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: next } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    await h.post("/v1/auth/logout", { refresh_token: next });
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: refreshToken })).status, 401);
    assert.equal(activeSessions(h), 0);
  });

  it("refuses unknown and expired tokens and clears a stale cookie", async () => {
    const h = createHarness();
    const unknown = await h.post("/v1/auth/refresh", undefined, webCookie("nope"));
    assert.equal(unknown.status, 401);
    assert.match(unknown.headers.get("set-cookie") ?? "", /^__Host-refresh_token=; Max-Age=0/);

    const { refreshToken } = await h.signInWeb(ana);
    h.advance(30 * 24 * 60 * 60 * 1000 + 1);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: refreshToken })).status, 401);
  });

  it("refuses the cookie from a missing or foreign Origin before touching the session", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    for (const origin of [null, "https://evil.test"]) {
      const response = await h.post("/v1/auth/refresh", undefined, webCookie(refreshToken, origin));
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM auth_used_refresh_tokens").get()?.n, 0);
    assert.equal((await h.post("/v1/auth/refresh", undefined, webCookie(refreshToken))).status, 200);
  });
});

describe("POST /v1/auth/logout", () => {
  async function threeSessions(h: ReturnType<typeof createHarness>) {
    return Promise.all([h.signInWeb(ana), h.signInWeb(ana), h.signInWeb(ana)].map(async (s) => (await s).refreshToken));
  }

  it("signs out only this device, every other device, or all of them", async () => {
    for (const [scope, remaining] of [["current", 2], ["others", 1], ["all", 0]] as const) {
      const h = createHarness();
      const [mine] = await threeSessions(h);
      assert.equal((await h.post("/v1/auth/logout", { scope, refresh_token: mine })).status, 204);
      assert.equal(activeSessions(h), remaining, scope);
      assert.equal((await h.post("/v1/auth/refresh", { refresh_token: mine })).status, scope === "others" ? 200 : 401, scope);
    }
  });

  it("signs out with the token whose replacement never arrived, however late", async () => {
    for (const [scope, remaining] of [["current", 2], ["others", 1], ["all", 0]] as const) {
      const h = createHarness();
      const [mine] = await threeSessions(h);
      assert.equal((await h.post("/v1/auth/refresh", { refresh_token: mine, renewal_code: CODE })).status, 200);
      h.advance(60_000);
      assert.equal((await h.post("/v1/auth/logout", { scope, refresh_token: mine, renewal_code: CODE })).status, 204, scope);
      assert.equal(activeSessions(h), remaining, scope);
      assert.equal((await h.post("/v1/auth/refresh", { refresh_token: mine, renewal_code: CODE })).status, scope === "others" ? 200 : 401, scope);
    }
  });

  it("clears the web cookie and refuses an unknown scope", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const cookie = webCookie(refreshToken);
    assert.equal((await h.post("/v1/auth/logout", { scope: "everything" }, cookie)).status, 400);
    const response = await h.post("/v1/auth/logout", undefined, cookie);
    assert.equal(response.status, 204);
    assert.match(response.headers.get("set-cookie") ?? "", /^__Host-refresh_token=; Max-Age=0/);
  });

  it("refuses the cookie from a missing or foreign Origin before touching the session", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    for (const origin of [null, "https://evil.test"]) {
      const response = await h.post("/v1/auth/logout", { scope: "all" }, webCookie(refreshToken, origin));
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal(activeSessions(h), 1);
  });

  it("refuses an expired or revoked refresh token without signing out other devices", async () => {
    const h = createHarness();
    const { refreshToken: stale } = await h.signInWeb(ana);
    h.advance(29 * 24 * 60 * 60 * 1000);
    const { refreshToken: revoked } = await h.signInWeb(ana);
    const { refreshToken: live } = await h.signInWeb(ana);
    assert.equal((await h.post("/v1/auth/logout", { refresh_token: revoked })).status, 204);
    h.advance(2 * 24 * 60 * 60 * 1000);

    for (const token of [stale, revoked]) {
      for (const scope of ["all", "others"]) {
        assert.equal((await h.post("/v1/auth/logout", { scope, refresh_token: token })).status, 401, scope);
      }
    }
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: live })).status, 200);
  });

  it("signs out a session whose refresh token a racing tab rotated a moment earlier", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: rotated } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    h.advance(5_000);
    assert.equal((await h.post("/v1/auth/logout", { refresh_token: refreshToken })).status, 204);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: rotated })).status, 401);
    assert.equal(activeSessions(h), 0);
  });

  it("signs out with the token before the last one while its replacement was used a moment ago", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: next } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken, renewal_code: CODE }));
    h.advance(14 * 60_000);
    await h.post("/v1/auth/refresh", { refresh_token: next });
    h.advance(30_000);
    assert.equal((await h.post("/v1/auth/logout", { refresh_token: refreshToken, renewal_code: CODE })).status, 204);
    assert.equal(activeSessions(h), 0);
  });

  it("refuses a rotated refresh token once its replacement was used and the grace window has passed", async () => {
    const h = createHarness();
    const { refreshToken } = await h.signInWeb(ana);
    const { refresh_token: rotated } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: refreshToken }));
    const { refresh_token: current } = await json<TokenResponse>(await h.post("/v1/auth/refresh", { refresh_token: rotated }));
    h.advance(REFRESH_REUSE_GRACE_MS);
    assert.equal((await h.post("/v1/auth/logout", { scope: "all", refresh_token: refreshToken })).status, 401);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: current })).status, 200);
  });
});

describe("purgeExpired", () => {
  it("drops expired states and codes and dead sessions, keeping live ones", async () => {
    const h = createHarness();
    await h.start({ platform: "web" });
    await h.signIn(ana, mobileStart);
    const { refreshToken } = await h.signInWeb(bruno);
    const { refreshToken: revoked } = await h.signInWeb(ana);
    await h.post("/v1/auth/logout", { refresh_token: revoked });

    await purgeExpired(h.env.OPS_DB, Date.parse("2026-12-13T12:11:00Z"));
    const count = (table: string) => h.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n;
    assert.equal(count("auth_oauth_states"), 0);
    assert.equal(count("auth_exchange_codes"), 0);
    assert.equal(count("auth_sessions"), 1);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: refreshToken })).status, 200);
  });
});
