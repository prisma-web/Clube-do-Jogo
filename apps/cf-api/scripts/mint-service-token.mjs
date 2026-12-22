import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { issueWebServiceToken } from "../src/auth/tokens.ts";

const USAGE = "node mint-service-token.mjs --key <file, or - for stdin> --expires <YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ> --out <new file> [--config <wrangler.jsonc>]";

function fail(message) {
  process.stderr.write(`mint-service-token: ${message}\n`);
  process.exit(1);
}

function orFail(message, run) {
  try {
    return run();
  } catch {
    return fail(message);
  }
}

const { values } = orFail(`usage ${USAGE}`, () =>
  parseArgs({
    options: {
      key: { type: "string" },
      expires: { type: "string" },
      out: { type: "string" },
      config: { type: "string", default: fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)) },
    },
  }),
);

const MAX_DAYS = 90;
const now = Math.floor(Date.now() / 1000);
const expires = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/.test(values.expires ?? "") ? new Date(values.expires) : new Date(Number.NaN);
const expiresAt = expires.getTime() / 1000;
if (!(expiresAt > now && expiresAt <= now + MAX_DAYS * 86400) || !expires.toISOString().startsWith(values.expires.slice(0, 10))) {
  fail(`--expires must be a future UTC date at most ${MAX_DAYS} days away, YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ`);
}
if (!values.key) fail("--key must name the file that holds the web server's private key, or - to read it from stdin");
if (!values.out) fail("--out must name the file to create");

const { JWT_ISSUER, JWT_AUDIENCE } = orFail("--config must be a Wrangler configuration in plain JSON", () => JSON.parse(readFileSync(values.config, "utf8")).vars ?? {});
if (!JWT_ISSUER || !JWT_AUDIENCE) fail("--config must set vars.JWT_ISSUER and vars.JWT_AUDIENCE");
const webServiceKey = orFail("--key could not be read; pass a file path or -, never the key itself", () => readFileSync(values.key === "-" ? 0 : values.key, "utf8"));

const token = await issueWebServiceToken(webServiceKey, { JWT_ISSUER, JWT_AUDIENCE }, now, expiresAt).catch(() =>
  fail("--key must hold the web server's private key, a P-256 JWK whose kid starts with web- (npm run signing-key -- --web)"),
);
orFail("--out could not be created; it must not exist yet", () => writeFileSync(values.out, token, { flag: "wx", mode: 0o600 }));
console.log(`service_role token for ${JWT_ISSUER} written, expires ${expires.toISOString()}`);
