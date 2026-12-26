import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it, mock } from "node:test";
import { resendSender } from "../src/auth/email";
import { generateEmailCode } from "../src/auth/email-code";
import { purgeExpired } from "../src/auth/store";
import type { Env } from "../src/env";
import { createHarness, WEB_ORIGIN } from "./harness";
import { startRealtime, type RealtimeServer } from "./realtime-harness";

type Harness = ReturnType<typeof createHarness>;
type TokenResponse = { access_token: string; refresh_token?: string; token_type: string; expires_in: number; user: { id: string; email: string } };

const DB_URL = "https://db.test/rest/v1";
const memberId = "2f1f3c3e-0000-4000-8000-000000000001";
const member = "caio@hotmail.com";
const stranger = "ninguem@hotmail.com";
const web = { origin: WEB_ORIGIN };
const MINUTE = 60_000;

function setup() {
  const h = createHarness();
  h.sqlite
    .prepare(
      "INSERT INTO auth_identities (user_id, email_norm, display_name, avatar_url, created_at, legacy_link_allowed) VALUES (?, ?, 'Caio', 'https://img.test/caio.png', '2025-01-01T00:00:00.000Z', 1)",
    )
    .run(memberId, member);
  return h;
}

const start = (h: Harness, email: unknown = member, ip = "198.51.100.1") => h.post("/v1/auth/email/start", { email }, { "cf-connecting-ip": ip });
const verify = (h: Harness, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  h.post("/v1/auth/email/verify", { email: member, platform: "mobile", ...body }, headers);
const lastCode = (h: Harness) => /\d{8}/.exec(h.email.sent.at(-1)?.subject ?? "")?.[0] ?? "";
const wrong = (code: string) => (code === "00000000" ? "00000001" : "00000000");
const count = (h: Harness, table: string) => h.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n;

async function requestCode(h: Harness, email = member) {
  assert.equal((await start(h, email)).status, 202);
  return lastCode(h);
}

async function assertInvalidCode(response: Response) {
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "invalid_code" });
  assert.equal(response.headers.get("set-cookie"), null);
}

describe("generateEmailCode", () => {
  it("pads to eight digits and throws away the random values that would favour the low codes", () => {
    const values = [4_294_967_295, 4_200_000_000, 42];
    const random = mock.method(crypto, "getRandomValues", (target: Uint32Array) => {
      target[0] = values.shift() ?? 0;
      return target;
    });
    try {
      assert.equal(generateEmailCode(), "00000042");
      assert.equal(random.mock.callCount(), 3);
    } finally {
      random.mock.restore();
    }
  });
});

describe("GET /v1/auth/methods", () => {
  it("lists the email code only while an email provider is configured", async () => {
    const h = setup();
    assert.deepEqual(await (await h.request("/v1/auth/methods")).json(), { methods: ["google", "email_code"] });
    h.email.configured = false;
    assert.deepEqual(await (await h.request("/v1/auth/methods")).json(), { methods: ["google"] });
  });
});

describe("the email code routes without an email provider", () => {
  it("answer 503 and store nothing", async () => {
    const h = setup();
    h.email.configured = false;
    for (const response of [await start(h), await verify(h, { code: "12345678" })]) {
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: "not_configured" });
    }
    assert.equal(count(h, "auth_email_codes"), 0);
  });
});

describe("POST /v1/auth/email/start", () => {
  it("emails an eight-digit code in plain Portuguese, without a link, to the stored address", async () => {
    const h = setup();
    assert.equal((await start(h, "  Caio@Hotmail.com ")).status, 202);
    const [message] = h.email.sent;
    const code = lastCode(h);
    assert.equal(h.email.sent.length, 1);
    assert.equal(message.to, member);
    assert.match(code, /^\d{8}$/);
    assert.ok(message.text.includes(code));
    assert.match(message.text, /10 minutos/);
    assert.doesNotMatch(message.text, /https?:|www\./);
  });

  it("stores a hash that depends on the signing key and never the code", async () => {
    const h = setup();
    const code = await requestCode(h);
    const stored = JSON.stringify(h.sqlite.prepare("SELECT * FROM auth_email_codes").all());
    assert.ok(!stored.includes(code));
    assert.match(String(h.sqlite.prepare("SELECT code_hash FROM auth_email_codes").get()?.code_hash), /^[A-Za-z0-9_-]{43}$/);
    const another = createHarness();
    Object.assign(h.env, { JWT_SIGNING_KEY: JSON.stringify({ ...JSON.parse(another.env.JWT_SIGNING_KEY), kid: "rotated" }) });
    await assertInvalidCode(await verify(h, { code }));
  });

  it("answers an unknown email with the same response and the same D1 round trips, and emails nobody", async () => {
    const h = setup();
    const answers = [];
    for (const email of [member, stranger]) {
      const before = h.roundTrips.count;
      const response = await start(h, email);
      answers.push({ status: response.status, body: await response.text(), headers: [...response.headers], trips: h.roundTrips.count - before });
    }
    assert.equal(answers[0].status, 202);
    assert.deepEqual(answers[0], answers[1]);
    assert.deepEqual(h.email.sent.map(({ to }) => to), [member]);
    assert.deepEqual(
      h.sqlite.prepare("SELECT email_norm, user_id FROM auth_email_codes ORDER BY email_norm").all().map((row) => ({ ...row })),
      [{ email_norm: member, user_id: memberId }, { email_norm: stranger, user_id: null }],
    );
  });

  it("answers before the provider does and keeps the 202 when the delivery fails, without logging the address or the code", async () => {
    const h = setup();
    const delivery = Promise.withResolvers<void>();
    h.email.deliver = () => delivery.promise;
    const logged = mock.method(console, "error", () => {});
    try {
      assert.equal((await start(h)).status, 202);
      delivery.reject(new Error("provider down"));
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(logged.mock.callCount(), 1);
      const output = logged.mock.calls.flatMap((call) => (call.arguments as unknown[]).map(String)).join(" ");
      assert.ok(!output.includes(member) && !output.includes(lastCode(h)));
    } finally {
      logged.mock.restore();
    }
  });

  it("refuses what is not an email address", async () => {
    const h = setup();
    for (const email of [null, 7, "", "caio", "caio@hotmail", "a b@hotmail.com", `${"a".repeat(250)}@x.co`]) {
      const response = await start(h, email);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: "invalid_email" });
    }
    assert.equal(count(h, "auth_email_codes"), 0);
  });

  it("allows one code a minute and five an hour per email, known or not", async () => {
    for (const email of [member, stranger]) {
      const h = setup();
      assert.equal((await start(h, email)).status, 202);
      h.advance(20_000);
      const early = await start(h, email.toUpperCase(), "198.51.100.2");
      assert.equal(early.status, 429);
      assert.equal(early.headers.get("retry-after"), "40");
      for (let sent = 1; sent < 5; sent += 1) {
        h.advance(MINUTE);
        assert.equal((await start(h, email)).status, 202, `code ${sent + 1}`);
      }
      h.advance(MINUTE);
      const late = await start(h, email);
      assert.equal(late.status, 429);
      assert.equal(late.headers.get("retry-after"), String(3600 - 320));
      h.advance(3600_000 - 320_000);
      assert.equal((await start(h, email)).status, 202);
    }
  });

  it("limits each address to twenty codes an hour without spending the limit of the next email", async () => {
    const h = setup();
    for (let i = 0; i < 20; i += 1) assert.equal((await start(h, `p${i}@example.com`)).status, 202);
    assert.equal((await start(h, member)).status, 429);
    assert.equal((await start(h, member, "198.51.100.9")).status, 202);
    h.blocked.add("ANON_LIMITER");
    assert.equal((await start(h, stranger, "198.51.100.10")).status, 429);
  });

  it("counts a whole IPv6 /64 as one address, and each IPv4 on its own", async () => {
    const h = setup();
    for (let i = 0; i < 20; i += 1) {
      assert.equal((await start(h, `six${i}@example.com`, `2001:db8:a:b:${(i * 4099).toString(16)}::${i + 1}`)).status, 202);
      assert.equal((await start(h, `four${i}@example.com`, `198.51.100.${i}`)).status, 202);
    }
    assert.equal((await start(h, member, "2001:db8:a:b:ffff::9")).status, 429);
    assert.equal((await start(h, member, "2001:db8:a:c::9")).status, 202);
  });

  it("lets the web read how long to wait", async () => {
    const h = setup();
    const response = await h.post("/v1/auth/email/start", { email: member }, web);
    assert.equal(response.headers.get("access-control-allow-origin"), WEB_ORIGIN);
    assert.match(response.headers.get("access-control-expose-headers") ?? "", /retry-after/i);
  });

  it("lets the web reuse a preflight for two hours, and gives another site nothing to reuse", async () => {
    const h = setup();
    const preflight = (origin: string) =>
      h.request("/v1/auth/email/start", { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
    const allowed = await preflight(WEB_ORIGIN);
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get("access-control-allow-origin"), WEB_ORIGIN);
    assert.equal(allowed.headers.get("access-control-max-age"), "7200");
    assert.equal((await preflight("https://other.test")).headers.get("access-control-allow-origin"), null);
  });
});

describe("POST /v1/auth/email/verify", () => {
  it("signs the app in with both tokens, like /exchange, and leaves the Google link untouched", async () => {
    const h = setup();
    const before = { ...h.sqlite.prepare("SELECT * FROM auth_identities WHERE user_id = ?").get(memberId) };
    const response = await verify(h, { email: " CAIO@hotmail.com", code: await requestCode(h) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("set-cookie"), null);
    const body = (await response.json()) as TokenResponse;
    assert.deepEqual(Object.keys(body).sort(), ["access_token", "expires_in", "refresh_token", "token_type", "user"]);
    assert.deepEqual(body.user, { id: memberId, email: member });
    assert.equal(body.expires_in, 900);
    assert.equal((await h.request("/v1/auth/me", { headers: { authorization: `Bearer ${body.access_token}` } })).status, 200);
    assert.equal((await h.post("/v1/auth/refresh", { refresh_token: body.refresh_token })).status, 200);
    assert.deepEqual({ ...h.sqlite.prepare("SELECT * FROM auth_identities WHERE user_id = ?").get(memberId) }, before);
    assert.equal(before.google_sub, null);
    assert.equal(before.legacy_link_allowed, 1);
  });

  it("signs the web in with the host-only cookie and keeps the refresh token out of the body", async () => {
    const h = setup();
    const response = await verify(h, { platform: "web", code: await requestCode(h) }, web);
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie") ?? "";
    for (const attribute of ["Path=/", "HttpOnly", "Secure", "SameSite=Lax", "Max-Age=2592000"]) assert.ok(cookie.includes(attribute), attribute);
    const refreshToken = /^__Host-refresh_token=([A-Za-z0-9_-]{43});/.exec(cookie)?.[1];
    assert.ok(refreshToken);
    const body = (await response.json()) as TokenResponse;
    assert.equal(body.refresh_token, undefined);
    assert.deepEqual(body.user, { id: memberId, email: member });
    const refreshed = await h.post("/v1/auth/refresh", undefined, { ...web, cookie: `__Host-refresh_token=${refreshToken}` });
    assert.equal(refreshed.status, 200);
  });

  it("refuses the web from a missing or foreign Origin, and an unknown platform, without spending a try", async () => {
    const h = setup();
    const code = await requestCode(h);
    for (const headers of [{}, { origin: "https://evil.test" }]) {
      const response = await verify(h, { platform: "web", code }, headers as Record<string, string>);
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal((await verify(h, { platform: "desktop", code }, web)).status, 400);
    assert.equal(h.sqlite.prepare("SELECT attempts FROM auth_email_codes").get()?.attempts, 0);
    assert.equal((await verify(h, { platform: "web", code }, web)).status, 200);
  });

  it("refuses a six-digit code, even the first or the last six of the right one", async () => {
    const h = setup();
    const code = await requestCode(h);
    for (const short of [code.slice(0, 6), code.slice(-6)]) await assertInvalidCode(await verify(h, { code: short }));
    assert.equal((await verify(h, { code })).status, 200);
  });

  it("accepts a code once, for ten minutes, and only the newest one", async () => {
    const h = setup();
    const first = await requestCode(h);
    h.advance(MINUTE);
    const second = await requestCode(h);
    if (first !== second) await assertInvalidCode(await verify(h, { code: first }));
    h.advance(10 * MINUTE - 1);
    assert.equal((await verify(h, { code: second })).status, 200);
    await assertInvalidCode(await verify(h, { code: second }));
    const third = await requestCode(h);
    h.advance(10 * MINUTE);
    await assertInvalidCode(await verify(h, { code: third }));
    assert.equal(count(h, "auth_sessions"), 1);
  });

  it("burns the code after five wrong tries and lets a new one in", async () => {
    const h = setup();
    const code = await requestCode(h);
    for (let i = 0; i < 4; i += 1) await assertInvalidCode(await verify(h, { code: wrong(code) }));
    assert.equal((await verify(h, { code })).status, 200, "the fifth try still counts");

    h.advance(MINUTE);
    const burnt = await requestCode(h);
    for (let i = 0; i < 5; i += 1) await assertInvalidCode(await verify(h, { code: wrong(burnt) }));
    await assertInvalidCode(await verify(h, { code: burnt }));
    h.advance(MINUTE);
    assert.equal((await verify(h, { code: await requestCode(h) })).status, 200);
  });

  it("answers an unknown email, a member without a code and a malformed code with the same error and round trips", async () => {
    const h = setup();
    await start(h, stranger);
    const code = await requestCode(h);
    const tries = [{ code: wrong(code) }, { email: stranger, code: "12345678" }, { email: "sem@codigo.com", code: "12345678" }, { code: "1234567" }, { code: 12345678 }, {}];
    const trips = [];
    for (const body of tries) {
      const before = h.roundTrips.count;
      await assertInvalidCode(await verify(h, body));
      trips.push(h.roundTrips.count - before);
    }
    assert.deepEqual(trips, tries.map(() => 1));
    assert.equal(count(h, "auth_sessions"), 0);
  });

  it("never signs anyone in with a code stored for an unknown email", async () => {
    const h = setup();
    await start(h, stranger);
    const code = await requestCode(h);
    h.sqlite.prepare("UPDATE auth_email_codes SET user_id = NULL").run();
    await assertInvalidCode(await verify(h, { code }));
    assert.equal(count(h, "auth_sessions"), 0);
  });

  it("is limited per address by ANON_LIMITER", async () => {
    const h = setup();
    h.blocked.add("ANON_LIMITER");
    assert.equal((await verify(h, { code: "12345678" }, { "cf-connecting-ip": "203.0.113.9" })).status, 429);
    assert.deepEqual(h.limiterKeys.ANON_LIMITER, ["203.0.113.9"]);
  });
});

describe("the profile behind an email code", () => {
  function withProfile(respond: () => Response) {
    const h = setup();
    Object.assign(h.env, { POSTGREST_URL: DB_URL });
    h.outbound.respond = respond;
    return h;
  }

  it("is ensured with the stored name and picture before the session opens", async () => {
    const h = withProfile(() => Response.json({ id: memberId, created: false }));
    assert.equal((await verify(h, { code: await requestCode(h) })).status, 200);
    assert.deepEqual(h.outbound.calls.map(({ url }) => url), [`${DB_URL}/rpc/ensure_profile`]);
    assert.deepEqual(JSON.parse(String(h.outbound.calls[0].init.body)), { p_user_id: memberId, p_display_name: "Caio", p_avatar_url: "https://img.test/caio.png" });
  });

  it("refuses a deleted account, and a database that is down, without a session or a cookie", async () => {
    const logged = mock.method(console, "error", () => {});
    try {
      for (const [reply, status, error] of [
        [() => Response.json({ code: "42501", message: "Account deleted" }, { status: 403 }), 403, "account_deleted"],
        [() => Response.json({ message: "unavailable" }, { status: 503 }), 502, "profile_unavailable"],
      ] as const) {
        const h = withProfile(reply);
        const response = await verify(h, { platform: "web", code: await requestCode(h) }, web);
        assert.equal(response.status, status);
        assert.deepEqual(await response.json(), { error });
        assert.equal(response.headers.get("set-cookie"), null);
        assert.equal(count(h, "auth_sessions"), 0);
      }
    } finally {
      logged.mock.restore();
    }
  });
});

describe("stored email codes", () => {
  it("are purged once expired and go away with the account", async () => {
    const h = setup();
    await start(h, stranger);
    h.advance(5 * MINUTE);
    await requestCode(h);
    await purgeExpired(h.env.OPS_DB, h.now() + 5 * MINUTE);
    assert.deepEqual(h.sqlite.prepare("SELECT email_norm FROM auth_email_codes").all().map((row) => row.email_norm), [member]);

    Object.assign(h.env, { POSTGREST_URL: DB_URL });
    h.outbound.respond = () => Response.json({ outcome: "deleted" });
    const { access_token } = (await (await verify(h, { code: lastCode(h) })).json()) as TokenResponse;
    h.advance(MINUTE);
    await requestCode(h);
    assert.equal((await h.post("/v1/auth/delete-account", {}, { authorization: `Bearer ${access_token}` })).status, 200);
    assert.equal(count(h, "auth_email_codes"), 0);
  });
});

describe("resendSender", () => {
  const configured = { RESEND_API_KEY: "re_test", EMAIL_FROM: "Clube do Jogo <entrar@clube.test>" } as Env;
  const message = { to: member, subject: "assunto", text: "corpo" };

  it("exists only with both the key and the sender address", () => {
    const fetch = async () => Response.json({});
    assert.equal(resendSender({} as Env, fetch), null);
    assert.equal(resendSender({ RESEND_API_KEY: "re_test" } as Env, fetch), null);
    assert.equal(resendSender({ EMAIL_FROM: "a@b.co" } as Env, fetch), null);
    assert.ok(resendSender(configured, fetch));
  });

  it("posts a plain-text email and turns a refusal into an error without the address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    let status = 200;
    const send = resendSender(configured, async (url, init) => {
      calls.push({ url, init });
      return Response.json({ message: `cannot send to ${member}` }, { status });
    });
    assert.ok(send);
    await send(message);
    assert.equal(calls[0].url, "https://api.resend.com/emails");
    assert.equal(calls[0].init.method, "POST");
    assert.equal(new Headers(calls[0].init.headers).get("authorization"), "Bearer re_test");
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), { from: configured.EMAIL_FROM, to: [member], subject: "assunto", text: "corpo" });
    status = 422;
    await assert.rejects(send(message), (error: Error) => /422/.test(error.message) && !error.message.includes(member));
  });
});

describe("email codes on Miniflare", () => {
  let rt: RealtimeServer;
  let ops: D1Database;
  let provider: () => Promise<void> = async () => undefined;

  before(async () => {
    rt = await startRealtime({ bindings: { RESEND_API_KEY: "re_test", EMAIL_FROM: "Clube do Jogo <entrar@clube.test>" } });
    ops = (await rt.mf.getD1Database("OPS_DB")) as unknown as D1Database;
    rt.handlers.push(async (call) => {
      if (call.path === "rpc/ensure_profile") return { body: { created: false } };
      if (call.path !== "/emails") return undefined;
      await provider();
      return { body: { id: "email-1" } };
    });
  });
  after(async () => {
    await rt.dispose();
  });

  async function newMember() {
    const userId = randomUUID();
    const email = `${userId}@hotmail.com`;
    await ops.prepare("INSERT INTO auth_identities (user_id, email_norm, created_at) VALUES (?1, ?2, ?3)").bind(userId, email, new Date().toISOString()).run();
    return { userId, email, ip: userId };
  }
  const startCode = ({ email, ip }: { email: string; ip: string }) => rt.post("/v1/auth/email/start", { email }, { "cf-connecting-ip": ip });
  const verifyCode = ({ email, ip }: { email: string; ip: string }, code: string) =>
    rt.post("/v1/auth/email/verify", { email, code, platform: "mobile" }, { "cf-connecting-ip": ip });
  async function delivered(email: string): Promise<string> {
    for (let i = 0; i < 400; i += 1) {
      const body = rt.calls.find((call) => call.path === "/emails" && (call.body as { to: string[] }).to[0] === email)?.body as { subject: string } | undefined;
      if (body) return /\d{8}/.exec(body.subject)?.[0] ?? "";
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("no email reached the provider");
  }

  it("answers a member as fast as a stranger while the provider is still busy, then limits both", async () => {
    const release = Promise.withResolvers<void>();
    provider = () => release.promise;
    try {
      const known = await newMember();
      for (const person of [known, { email: "ninguem@example.com", ip: "stranger" }]) {
        const response = await startCode(person);
        assert.equal(response.status, 202);
        assert.equal(await response.text(), JSON.stringify({ ok: true }));
        const again = await startCode(person);
        assert.equal(again.status, 429);
        assert.ok(Number(again.headers.get("retry-after")) > 50);
      }
      assert.match(await delivered(known.email), /^\d{8}$/);
      assert.equal(rt.calls.filter((call) => call.path === "/emails").length, 1);
    } finally {
      release.resolve();
      provider = async () => undefined;
    }
  });

  it("opens exactly one session when the same code arrives many times at once", async () => {
    const person = await newMember();
    await startCode(person);
    const code = await delivered(person.email);
    const statuses = (await Promise.all(Array.from({ length: 10 }, () => verifyCode(person, code)))).map(({ status }) => status).sort();
    assert.deepEqual(statuses, [200, ...Array(9).fill(401)]);
    const sessions = await ops.prepare("SELECT count(*) AS n FROM auth_sessions WHERE user_id = ?1").bind(person.userId).first<{ n: number }>();
    assert.equal(sessions?.n, 1);
  });

  it("counts every wrong try of a burst, so the right code after it is refused", async () => {
    const person = await newMember();
    await startCode(person);
    const code = await delivered(person.email);
    const burst = await Promise.all(Array.from({ length: 12 }, () => verifyCode(person, wrong(code))));
    assert.ok(burst.every(({ status }) => status === 401));
    assert.equal((await verifyCode(person, code)).status, 401);
  });
});
