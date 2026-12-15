import type { Context, MiddlewareHandler } from "hono";
import type { Bucket, Verdict } from "../durable-objects/sliding-window";
import type { AppEnv, Env } from "../env";

type KeyOf = (c: Context<AppEnv>) => string;

function ipv6Network(ip: string): string {
  const [head, tail] = ip.split("::").map((side) => (side ? side.split(":") : []));
  const groups = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}

export const clientIp: KeyOf = (c) => {
  const ip = (c.req.header("cf-connecting-ip") ?? "unknown").replace(/^::ffff:(?=\d+\.)/i, "");
  return ip.includes(":") ? ipv6Network(ip) : ip;
};

export function tooManyRequests(c: Context<AppEnv>, retryAfterSeconds: number): Response {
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

export async function hitBucket(env: Env, bucket: Bucket, key: string): Promise<Verdict> {
  return env.RATE_LIMIT_DO.getByName(`${bucket}:${key}`).hit(bucket);
}

export function globalLimit(bucket: Bucket, key: KeyOf): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const verdict = await hitBucket(c.env, bucket, key(c));
    if (!verdict.allowed) return tooManyRequests(c, verdict.retryAfterSeconds);
    await next();
  };
}
