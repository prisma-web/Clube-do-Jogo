import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authRedirectTarget,
  loginReturnPath,
  safeNext,
} from "../../apps/web/src/lib/redirects";

test("safeNext keeps same-site paths", () => {
  assert.equal(safeNext("/convite/abc?x=1"), "/convite/abc?x=1");
  assert.equal(safeNext("/perfil?list=backlog#top"), "/perfil?list=backlog#top");
  assert.equal(safeNext("/a/../conta"), "/conta");
  assert.equal(safeNext("/%5C%5Cevil.test"), "/%5C%5Cevil.test");
});

test("safeNext rejects every form that resolves to another origin", () => {
  for (const value of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
    "/\nheader",
    "/\t/evil.test",
    "/.//evil.test",
    "/..//evil.test",
    "/a/..//evil.test",
    "/%2e//evil.test",
    "/%2E%2E//evil.test",
    "/./\\evil.test",
    "evil.test",
    "",
    null,
    undefined,
  ])
    assert.equal(safeNext(value), "/clubes", String(value));
});

test("safeNext output never leaves the site when resolved by a browser", () => {
  for (const value of ["/.//evil.test/x", "/..//evil.test", "/%2e//evil.test"]) {
    const resolved = new URL(safeNext(value), "https://club.example");
    assert.equal(resolved.origin, "https://club.example");
  }
});

test("authRedirectTarget unwraps Supabase RedirectTo values", () => {
  const site = "https://club.example";
  assert.equal(
    authRedirectTarget(
      "https://club.example/auth/callback?next=%2Fconvite%2Fabc",
      site,
      "/clubes",
    ),
    "/convite/abc",
  );
  assert.equal(
    authRedirectTarget("/conta/seguranca", site, "/clubes"),
    "/conta/seguranca",
  );
  // Supabase falls back to the bare site URL when redirect_to is not allow-listed.
  assert.equal(
    authRedirectTarget("https://club.example", site, "/conta/seguranca"),
    "/conta/seguranca",
  );
  for (const value of [
    "https://evil.test/auth/callback?next=/clubes",
    "https://club.example/auth/callback?next=//evil.test",
    "https://club.example/auth/confirm?next=/.//evil.test",
    "//evil.test",
    "not a url",
  ])
    assert.equal(authRedirectTarget(value, site, "/clubes"), "/clubes", value);
});

test("loginReturnPath keeps the protected page the login form replaced", () => {
  const at = (pathname: string, search = "", hash = "") =>
    loginReturnPath({ pathname, search, hash });
  assert.equal(at("/perfil", "?list=backlog"), "/perfil?list=backlog");
  assert.equal(at("/entrar"), "/clubes");
  assert.equal(at("/entrar", "?next=%2Fconvite%2Fabc"), "/convite/abc");
  assert.equal(at("/entrar", "?next=%2F.%2F%2Fevil.test"), "/clubes");
  assert.equal(at("/"), "/clubes");
});
