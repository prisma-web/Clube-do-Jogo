import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLocalJWKSet, importJWK, jwtVerify, SignJWT, type JSONWebKeySet } from "jose";
import { issueServiceToken } from "../src/auth/tokens";
import { assertServiceToken, createHarness, signingJwk, type GoogleUser } from "./harness";

const ana = { sub: "google-ana", email: "ana@gmail.com", name: "Ana Souza" };

async function connectedHarness() {
  const h = createHarness();
  Object.assign(h.env, {
    POSTGREST_URL: "https://db.test/rest/v1",
    POSTGREST_SERVICE_ROLE_KEY: "leftover-static-key",
    JWT_SIGNING_KEY: JSON.stringify(await signingJwk("first")),
  });
  h.outbound.respond = (call) => Response.json(call.url.endsWith("/rpc/ensure_profile") ? { id: "x", created: true } : { outcome: "deleted" });

  async function tokenOfLastCall(path: string) {
    const call = h.outbound.calls.at(-1);
    assert.equal(call?.url, `https://db.test/rest/v1/rpc/${path}`);
    return assertServiceToken(new Headers(call?.init.headers).get("authorization"), await h.request("/.well-known/jwks.json"), h.now());
  }

  async function signIn(user: GoogleUser = ana) {
    const sent = h.outbound.calls.length;
    const { refreshToken } = await h.signInWeb(user);
    assert.equal(h.outbound.calls.length, sent + 1);
    return { refreshToken, token: await tokenOfLastCall("ensure_profile") };
  }

  return { h, signIn, tokenOfLastCall };
}

describe("the Worker's service token", () => {
  it("is signed by the Worker for ensure_profile and account deletion, whatever static key is left in the environment", async () => {
    const { h, signIn, tokenOfLastCall } = await connectedHarness();
    const { refreshToken, token } = await signIn();
    const { access_token } = (await (await h.post("/v1/auth/refresh", { refresh_token: refreshToken })).json()) as { access_token: string };
    const deleted = await h.post("/v1/auth/delete-account", {}, { authorization: `Bearer ${access_token}` });
    assert.equal(deleted.status, 200);
    assert.equal(await tokenOfLastCall("delete_user_account_data"), token);
  });

  it("is reused while it has more than a minute left and renewed after", async () => {
    const { h, signIn } = await connectedHarness();
    const { token } = await signIn();
    h.advance(239_000);
    assert.equal((await signIn()).token, token);
    h.advance(1_000);
    const renewed = (await signIn()).token;
    assert.notEqual(renewed, token);
    h.advance(60_000);
    assert.equal((await signIn()).token, renewed);
  });

  it("follows a new signing key at once", async () => {
    const { h, signIn } = await connectedHarness();
    const { token } = await signIn();
    h.env.JWT_SIGNING_KEY = JSON.stringify(await signingJwk("second"));
    assert.notEqual((await signIn()).token, token);
  });

  it("is not accepted as a member's access token", async () => {
    const h = createHarness();
    const now = Math.floor(h.now() / 1000);
    const authorization = `Bearer ${await issueServiceToken(h.env, now, now + 300)}`;
    assert.equal((await h.request("/v1/auth/me", { headers: { authorization } })).status, 401);
  });
});

describe("the web server's service key", () => {
  async function withWebKey() {
    const h = createHarness();
    const webKey = await signingJwk("web-server");
    h.env.JWT_WEB_SERVICE_PUBLIC_KEY = JSON.stringify({ ...webKey, d: undefined });
    const now = Math.floor(h.now() / 1000);
    const sign = async (claims: Record<string, unknown>) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "ES256", typ: "JWT", kid: "web-server" })
        .setIssuer("https://api.test")
        .setAudience("authenticated")
        .setIssuedAt(now)
        .setExpirationTime(now + 3600)
        .sign(await importJWK(webKey, "ES256"));
    const jwks = async () => (await (await h.request("/.well-known/jwks.json")).json()) as JSONWebKeySet;
    return { h, sign, jwks };
  }

  it("is published beside the Worker's keys, so the Data API accepts what the web server signs", async () => {
    const { h, sign, jwks } = await withWebKey();
    const published = await jwks();
    assert.deepEqual(published.keys.map((key) => key.kid), ["current", "previous", "web-server"]);
    const { payload } = await jwtVerify(await sign({ role: "service_role" }), createLocalJWKSet(published), {
      issuer: "https://api.test",
      audience: "authenticated",
      currentDate: new Date(h.now()),
    });
    assert.equal(payload.role, "service_role");
  });

  it("never signs a member's access token the Worker accepts", async () => {
    const { h, sign } = await withWebKey();
    const forged = await sign({ role: "authenticated", sub: "someone", email: "someone@example.com", sid: "s", session_id: "s" });
    assert.equal((await h.request("/v1/auth/me", { headers: { authorization: `Bearer ${forged}` } })).status, 401);
  });

  it("leaves the JWKS when removed, and members stay signed in", async () => {
    const { h, jwks } = await withWebKey();
    const { refreshToken } = await h.signInWeb(ana);
    const { access_token } = (await (await h.post("/v1/auth/refresh", { refresh_token: refreshToken })).json()) as { access_token: string };
    delete h.env.JWT_WEB_SERVICE_PUBLIC_KEY;
    assert.deepEqual((await jwks()).keys.map((key) => key.kid), ["current", "previous"]);
    assert.equal((await h.request("/v1/auth/me", { headers: { authorization: `Bearer ${access_token}` } })).status, 200);
  });

  it("is left out of the JWKS when it is not a public JWK whose kid starts with web-, and members keep signing in", async (t) => {
    const errors = t.mock.method(console, "error", () => {});
    const broken = [
      "not json",
      JSON.stringify({ kty: "EC", crv: "P-256" }),
      JSON.stringify({ ...(await signingJwk("current")), d: undefined }),
      JSON.stringify({ ...(await signingJwk("site-key")), d: undefined }),
      JSON.stringify({ ...(await signingJwk("web-off-the-curve")), d: undefined, x: "AAAA" }),
    ];
    for (const value of broken) {
      const h = createHarness();
      h.env.JWT_WEB_SERVICE_PUBLIC_KEY = value;
      const jwks = await h.request("/.well-known/jwks.json");
      assert.equal(jwks.status, 200, value);
      assert.deepEqual(((await jwks.json()) as JSONWebKeySet).keys.map((key) => key.kid), ["current", "previous"], value);
      const { refreshToken } = await h.signInWeb(ana);
      assert.equal((await h.post("/v1/auth/refresh", { refresh_token: refreshToken })).status, 200, value);
    }
    assert.ok(errors.mock.calls.length >= broken.length);
    assert.ok(errors.mock.calls.every((call) => !JSON.stringify(call.arguments).includes("not json")), "the secret reached the log");
  });
});
