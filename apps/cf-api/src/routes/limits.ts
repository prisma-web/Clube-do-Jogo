import { Hono } from "hono";
import type { AppEnv } from "../env";
import { capBody, readBody } from "../middleware/body";
import { requireSecret } from "../middleware/require-user";

const VISITOR_KEY = /^[0-9a-f]{32}$/;
const VISITOR_BODY_BYTES = 256;

export function limitRoutes() {
  return new Hono<AppEnv>().post("/visitor", requireSecret("VISITOR_LIMIT_SECRET"), capBody(VISITOR_BODY_BYTES), async (c) => {
    const { key } = await readBody(c);
    if (typeof key !== "string" || !VISITOR_KEY.test(key)) return c.json({ error: "invalid_request" }, 400);
    const limiter = c.env.RATE_LIMIT_DO.getByName("visitor:catalog", { locationHint: "sam" });
    return c.json(await limiter.countVisitor(key));
  });
}
