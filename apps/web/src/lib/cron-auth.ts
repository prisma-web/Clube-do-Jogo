import { timingSafeEqual } from "node:crypto";
import { serverSecret } from "./server-secret";

function matches(provided: string, secret: string | null | undefined) {
  if (!secret) return false;
  const given = Buffer.from(provided);
  const expected = Buffer.from(secret);
  return (
    given.length === expected.length &&
    timingSafeEqual(Uint8Array.from(given), Uint8Array.from(expected))
  );
}

export async function cronAuthorized(request: Request) {
  const provided = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
  if (!provided) return false;
  return (
    matches(provided, process.env.CRON_SECRET) ||
    matches(provided, await serverSecret("cron_secret"))
  );
}
