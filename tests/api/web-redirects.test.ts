import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authRedirectTarget,
  loginReturnPath,
  safeNext,
} from "../../apps/web/src/lib/redirects";

test("the web re-exports the domain redirect rules (edge cases in packages/domain/src/auth.test.ts)", () => {
  assert.equal(safeNext("/.//evil.test"), "/inicio");
  assert.equal(
    authRedirectTarget("https://evil.test/x", "https://club.example", "/clubes"),
    "/clubes",
  );
});

test("loginReturnPath keeps the protected page the login form replaced", () => {
  const at = (pathname: string, search = "", hash = "") =>
    loginReturnPath({ pathname, search, hash });
  assert.equal(at("/perfil", "?list=backlog"), "/perfil?list=backlog");
  assert.equal(at("/entrar"), "/inicio");
  assert.equal(at("/entrar", "?next=%2Fconvite%2Fabc"), "/convite/abc");
  assert.equal(at("/entrar", "?next=%2F.%2F%2Fevil.test"), "/inicio");
  for (const next of ["/entrar", "/entrar?next=/clubes", "/entrar/"]) assert.equal(at("/entrar", `?next=${encodeURIComponent(next)}`), "/inicio", next);
  assert.equal(at("/"), "/inicio");
});
