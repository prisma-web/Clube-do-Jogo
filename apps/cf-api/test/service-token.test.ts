import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
