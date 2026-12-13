import type { Context, MiddlewareHandler } from "hono";
import type { Bucket } from "../durable-objects/sliding-window";
import type { AppEnv } from "../env";

type KeyOf = (c: Context<AppEnv>) => string;

export const clientIp: KeyOf = (c) => c.req.header("cf-connecting-ip") ?? "unknown";

function tooManyRequests(c: Context<AppEnv>, retryAfterSeconds: number): Response {
  c.header("retry-after", String(retryAfterSeconds));
  return c.json({ error: "rate_limited" }, 429);
}

export function edgeLimit(binding: "READ_LIMITER" | "ANON_LIMITER", key: KeyOf): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { success } = await c.env[binding].limit({ key: key(c) });
    if (!success) return tooManyRequests(c, 60);
    await next();
  };
}

export function globalLimit(bucket: Bucket, key: KeyOf): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const verdict = await c.env.RATE_LIMIT_DO.getByName(`${bucket}:${key(c)}`).hit(bucket);
    if (!verdict.allowed) return tooManyRequests(c, verdict.retryAfterSeconds);
    await next();
  };
}
