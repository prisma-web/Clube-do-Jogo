import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../env";

export type Body = Record<string, unknown>;

export async function readBody(c: Context<AppEnv>): Promise<Body> {
  const body: unknown = await c.req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Body) : {};
}

export function capBody(maxSize: number) {
  return bodyLimit({ maxSize, onError: (c) => c.json({ error: "payload_too_large" }, 413) });
}

export function afterResponse(c: Context<AppEnv>, task: () => Promise<unknown>): void {
  const run = task().catch((error: unknown) => console.error("background task failed", error));
  try {
    c.executionCtx.waitUntil(run);
  } catch {
    return;
  }
}
