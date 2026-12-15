import type { MiddlewareHandler } from "hono";
import { verifyAccessToken } from "../auth/tokens";
import { secretMatches } from "../crypto";
import type { AppEnv } from "../env";

export function requireUser(now: () => number): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = bearer(c.req.header("authorization"));
    const user = token ? await verifyAccessToken(c.env, token, now()) : null;
    if (!user) return c.json({ error: "unauthorized" }, 401);
    c.set("user", user);
    await next();
  };
}

export function bearer(header: string | undefined): string | null {
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

type ServiceSecret = "PUSH_ENQUEUE_SECRET" | "PUSH_WORKER_SECRET" | "REALTIME_BROADCAST_SECRET" | "VISITOR_LIMIT_SECRET";

export function requireSecret(name: ServiceSecret): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const expected = c.env[name];
    if (!expected) return c.json({ error: "not_configured" }, 503);
    if (!(await secretMatches(bearer(c.req.header("authorization")) ?? "", expected))) return c.json({ error: "unauthorized" }, 401);
    await next();
  };
}
