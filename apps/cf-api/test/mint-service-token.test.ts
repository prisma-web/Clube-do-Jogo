import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeProtectedHeader, importJWK, jwtVerify } from "jose";
import { currentSigningKey, signingJwk } from "./harness";

const SCRIPT = fileURLToPath(new URL("../scripts/mint-service-token.mjs", import.meta.url));
const ISSUER = "https://clubedojogo-api.prismasoft.net";
const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();
const EXPIRES = `${inDays(80).slice(0, 19)}Z`;
const BARE_DAY = inDays(45).slice(0, 10);
const webServiceKey = await signingJwk("web-2026-12-21-test");
const { d: privateHalf, ...publicKey } = webServiceKey;
const signingKey = JSON.stringify(webServiceKey);

const root = mkdtempSync(join(tmpdir(), "mint-service-token-"));
let dir: string;
let keyFile: string;
let out: string;

after(() => rmSync(root, { recursive: true }));
beforeEach(() => {
  dir = mkdtempSync(join(root, "run-"));
  keyFile = join(dir, "key.json");
  out = join(dir, "token");
  writeFileSync(keyFile, `${signingKey}\n`, { mode: 0o600 });
});

function mint(args: string[], input = "") {
  const umask = process.umask(0);
  try {
    const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, input, encoding: "utf8", env: { PATH: process.env.PATH } });
    const output = stdout + stderr;
    assert.ok(privateHalf && !output.includes(privateHalf), "the private key reached the terminal");
    assert.ok(!output.includes(publicKey.x ?? ""), "the key reached the terminal");
    assert.ok(!output.includes("eyJ"), "a token reached the terminal");
    return { status, output };
  } finally {
    process.umask(umask);
  }
}

describe("mint-service-token", () => {
  it("writes a service_role token the public key verifies, with the Worker's kid, iss and aud and the requested exp", async () => {
    const { status, output } = mint(["--key", keyFile, "--expires", EXPIRES, "--out", out]);
    assert.equal(status, 0, output);
    assert.equal(statSync(out).mode & 0o777, 0o600);
    const token = readFileSync(out, "utf8");
    assert.deepEqual(decodeProtectedHeader(token), { alg: "ES256", typ: "JWT", kid: webServiceKey.kid });
    const { payload } = await jwtVerify(token, await importJWK(publicKey, "ES256"), { issuer: ISSUER, audience: "authenticated" });
    assert.equal(payload.role, "service_role");
    assert.equal(payload.exp, Date.parse(EXPIRES) / 1000);
  });

  it("reads the key from stdin and takes a bare date as midnight UTC", async () => {
    const { status, output } = mint(["--key", "-", "--expires", BARE_DAY, "--out", out], signingKey);
    assert.equal(status, 0, output);
    const { payload } = await jwtVerify(readFileSync(out, "utf8"), await importJWK(publicKey, "ES256"), { issuer: ISSUER, audience: "authenticated" });
    assert.equal(payload.exp, Date.parse(`${BARE_DAY}T00:00:00Z`) / 1000);
  });

  it("takes the issuer and audience from the Worker configuration given in --config", async () => {
    const config = join(dir, "wrangler.json");
    writeFileSync(config, JSON.stringify({ vars: { JWT_ISSUER: "https://preview.test", JWT_AUDIENCE: "preview" } }));
    const { status, output } = mint(["--key", keyFile, "--expires", EXPIRES, "--out", out, "--config", config]);
    assert.equal(status, 0, output);
    await jwtVerify(readFileSync(out, "utf8"), await importJWK(publicKey, "ES256"), { issuer: "https://preview.test", audience: "preview" });
  });

  it("refuses a --config without vars instead of crashing", () => {
    const config = join(dir, "wrangler.json");
    writeFileSync(config, JSON.stringify({ name: "no-vars" }));
    const { status, output } = mint(["--key", keyFile, "--expires", EXPIRES, "--out", out, "--config", config]);
    assert.equal(status, 1);
    assert.match(output, /^mint-service-token: --config /);
    assert.equal(existsSync(out), false);
  });

  it("refuses a missing, past, unreadable or more than 90 days away expiry", () => {
    for (const expiry of [[], ["--expires", "2020-01-01"], ["--expires", "90d"], ["--expires", "2099-02-30"], ["--expires", "2099-06-15T12:30"], ["--expires", inDays(92).slice(0, 10)], ["--expires", "9999-12-31"]]) {
      const { status, output } = mint(["--key", keyFile, "--out", out, ...expiry]);
      assert.equal(status, 1, expiry.join(" "));
      assert.match(output, /^mint-service-token: --expires /);
      assert.equal(existsSync(out), false);
    }
  });

  it("refuses a key given on the command line, broken JSON and a public key, without echoing them", () => {
    const broken = join(dir, "broken.json");
    const publicOnly = join(dir, "public.json");
    writeFileSync(broken, privateHalf ?? "");
    writeFileSync(publicOnly, JSON.stringify(publicKey));
    for (const args of [["--key", signingKey], [signingKey], [`--key=${signingKey}`], [`--${signingKey}`], ["--key", broken], ["--key", publicOnly], []]) {
      const { status, output } = mint([...args, "--expires", EXPIRES, "--out", out]);
      assert.equal(status, 1);
      assert.match(output, /^mint-service-token: (--key|usage) /);
      assert.equal(existsSync(out), false);
    }
  });

  it("refuses the Worker's own signing key, whose kid does not start with web-", () => {
    writeFileSync(keyFile, JSON.stringify(currentSigningKey));
    const { status, output } = mint(["--key", keyFile, "--expires", EXPIRES, "--out", out]);
    assert.equal(status, 1);
    assert.match(output, /^mint-service-token: --key /);
    assert.equal(existsSync(out), false);
  });

  it("signing-key --web makes a key the script accepts", async () => {
    const made = spawnSync(process.execPath, ["--import", "tsx", fileURLToPath(new URL("../scripts/signing-key.ts", import.meta.url)), "--web"], { encoding: "utf8" });
    assert.equal(made.status, 0, made.stderr);
    assert.match((JSON.parse(made.stdout) as { kid: string }).kid, /^web-/);
    writeFileSync(keyFile, made.stdout);
    assert.equal(mint(["--key", keyFile, "--expires", EXPIRES, "--out", out]).status, 0);
  });

  it("refuses to write over an existing file", () => {
    writeFileSync(out, "keep", { mode: 0o644 });
    const { status, output } = mint(["--key", keyFile, "--expires", EXPIRES, "--out", out]);
    assert.equal(status, 1);
    assert.match(output, /^mint-service-token: --out /);
    assert.equal(readFileSync(out, "utf8"), "keep");
  });
});
