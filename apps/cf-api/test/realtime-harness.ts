import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { Log, LogLevel, Miniflare, type WebSocket as MiniflareSocket } from "miniflare";
import { issueAccessToken } from "../src/auth/tokens";
import { sha256 } from "../src/crypto";
import type { Env } from "../src/env";
import { currentSigningKey, WEB_ORIGIN } from "./harness";

export const BROADCAST_SECRET = "broadcast-secret-0123456789abcdef";
export const POSTGREST_URL = "https://db.test/rest/v1";
export const API = "https://api.test";

export const TOKEN_ENV = {
  JWT_ISSUER: "https://api.test",
  JWT_AUDIENCE: "authenticated",
  WEB_ORIGIN,
  JWT_SIGNING_KEY: JSON.stringify(currentSigningKey),
} as unknown as Env;

export type PostgrestCall = { host: string; method: string; path: string; query: URLSearchParams; body: unknown; authorization: string | null; apikey: string | null };
export type PostgrestReply = { status?: number; body?: unknown };
export type PostgrestHandler = (call: PostgrestCall) => PostgrestReply | Promise<PostgrestReply | undefined> | undefined;

export function callerOf(call: Pick<PostgrestCall, "authorization">): string | undefined {
  const payload = call.authorization?.split(".")[1] ?? "";
  return (JSON.parse(Buffer.from(payload, "base64url").toString() || "{}") as { sub?: string }).sub;
}

export const ownMembership = (call: PostgrestCall) => [{ club_id: call.query.get("club_id")?.slice(3), user_id: callerOf(call) }];

const MIGRATIONS = new URL("../migrations/ops/", import.meta.url);

const bundle = await build({
  entryPoints: [new URL("./clocked-worker.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2023",
  write: false,
  external: ["cloudflare:workers"],
  conditions: ["workerd", "worker", "browser"],
  mainFields: ["module", "main"],
  logLevel: "silent",
});

export async function startRealtime(options: { bindings?: Record<string, string> } = {}) {
  const calls: PostgrestCall[] = [];
  let clockOffset = 0;
  const clock = () => Date.now() + clockOffset;
  const handlers: PostgrestHandler[] = [];
  const text = (value: string) => ({ type: "text" as const, value });
  const durableObject = (exportName: string) => ({ type: "durable-object" as const, worker: "api", exportName });
  const limiter = (namespace: string) => ({ type: "rate-limit" as const, namespace, simple: { limit: 10_000, period: 60 as const } });
  const vars = {
    JWT_ISSUER: "https://api.test",
    JWT_AUDIENCE: "authenticated",
    WEB_ORIGIN,
    MOBILE_SCHEMES: "clubedojogo",
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-secret",
    JWT_SIGNING_KEY: JSON.stringify(currentSigningKey),
    POSTGREST_URL,
    POSTGREST_APIKEY: "anon-key",
    REALTIME_BROADCAST_SECRET: BROADCAST_SECRET,
    ...options.bindings,
  };
  const mf = new Miniflare({
    ...(process.env.MF_DEBUG ? { log: new Log(LogLevel.DEBUG) } : {}),
    workers: [
      {
        config: {
          name: "api",
          compatibilityDate: "2026-12-01",
          manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: bundle.outputFiles[0].text } } },
          env: {
            ...Object.fromEntries(Object.entries(vars).filter(([, value]) => value !== "").map(([name, value]) => [name, text(value)])),
            OPS_DB: { type: "d1", id: "ops" },
            READ_LIMITER: limiter("1001"),
            ANON_LIMITER: limiter("1002"),
            RATE_LIMIT_DO: durableObject("RateLimitDO"),
            USER_DO: durableObject("UserDO"),
            CLUB_DO: durableObject("ClubDO"),
            GOTY_DO: durableObject("GotyDO"),
          },
          exports: Object.fromEntries(
            ["RateLimitDO", "UserDO", "ClubDO", "GotyDO"].map((name) => [name, { type: "durable-object" as const, storage: "sqlite" as const }]),
          ),
        },
        dev: {
          outboundService: {
            type: "fetcher",
            handler: async (request) => {
              const url = new URL(request.url);
              const body = await request.text();
              const call: PostgrestCall = {
                host: url.host,
                method: request.method,
                path: url.pathname.replace("/rest/v1/", ""),
                query: url.searchParams,
                body: body ? JSON.parse(body) : undefined,
                authorization: request.headers.get("authorization"),
                apikey: request.headers.get("apikey"),
              };
              calls.push(call);
              for (const handler of handlers) {
                const reply = await handler(call);
                if (reply?.status === 204) return new Response(null, { status: 204 }) as never;
                if (reply) return Response.json(reply.body ?? null, { status: reply.status ?? 200 }) as never;
              }
              return Response.json({ message: "not found" }, { status: 404 }) as never;
            },
          },
        },
      },
    ],
  });
  await mf.ready;
  const ops = await mf.getD1Database("OPS_DB");
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort()) {
    for (const statement of readFileSync(new URL(file, MIGRATIONS), "utf8").split(";")) {
      if (statement.trim()) await ops.prepare(statement).run();
    }
  }

  const bearer = async (userId: string, sessionId = `session-${userId}`) => {
    const now = new Date().toISOString();
    await ops
      .prepare("INSERT OR IGNORE INTO auth_identities (user_id, email_norm, created_at) VALUES (?1, ?2, ?3)")
      .bind(userId, `${userId}@example.com`, now)
      .run();
    await ops
      .prepare("INSERT OR IGNORE INTO auth_sessions (id, user_id, refresh_token_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(sessionId, userId, await sha256(`refresh-${sessionId}`), new Date(Date.now() + 86_400_000).toISOString(), now)
      .run();
    return {
      authorization: `Bearer ${await issueAccessToken(TOKEN_ENV, { userId, email: `${userId}@example.com`, sessionId }, Math.floor(clock() / 1000))}`,
    };
  };

  async function session(userId: string) {
    const now = new Date().toISOString();
    const sessionId = randomUUID();
    const refreshToken = `refresh-${randomUUID()}`;
    await ops
      .prepare("INSERT OR IGNORE INTO auth_identities (user_id, email_norm, created_at) VALUES (?1, ?2, ?3)")
      .bind(userId, `${userId}@example.com`, now)
      .run();
    await ops
      .prepare("INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(sessionId, userId, await sha256(refreshToken), new Date(Date.now() + 86_400_000).toISOString(), now)
      .run();
    return { userId, sessionId, refreshToken, headers: await bearer(userId, sessionId) };
  }

  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) =>
    mf.dispatchFetch(`${API}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

  async function ticket(userId: string, body: Record<string, unknown>, headers?: Record<string, string>) {
    const response = await post("/v1/realtime/ticket", body, headers ?? (await bearer(userId)));
    return { response, json: (await response.json()) as { ticket: string; url: string; expiresAt: string; authExpiresAt: string } };
  }

  async function advance(ms: number) {
    clockOffset += ms;
    await mf.dispatchFetch(`${API}/__clock?offset=${clockOffset}`);
  }

  async function upgrade(url: string, headers: Record<string, string> = {}) {
    const target = new URL(url);
    target.protocol = "https:";
    return mf.dispatchFetch(target.toString(), { headers: { upgrade: "websocket", ...headers } });
  }

  async function open(url: string, headers: Record<string, string> = {}) {
    const response = await upgrade(url, headers);
    if (response.status !== 101 || !response.webSocket) throw new Error(`upgrade ${response.status}`);
    const opened = socket(response.webSocket);
    opened.send("ping");
    await opened.waitFor("pong");
    return opened;
  }

  async function connect(userId: string, body: Record<string, unknown>, headers: Record<string, string> = {}, auth?: Record<string, string>) {
    const minted = await ticket(userId, body, auth);
    if (minted.response.status !== 200) throw new Error(`ticket ${minted.response.status}`);
    return open(minted.json.url, headers);
  }

  const cron = async (expression: string) => {
    const worker = await mf.getWorker("api");
    return worker.scheduled({ cron: expression, scheduledTime: new Date() });
  };

  return {
    mf,
    cron,
    ops,
    calls,
    handlers,
    bearer,
    session,
    post,
    ticket,
    advance,
    upgrade,
    open,
    connect,
    async dispose() {
      await mf.dispose();
    },
  };
}

export type RealtimeServer = Awaited<ReturnType<typeof startRealtime>>;

export function socket(ws: MiniflareSocket) {
  const messages: string[] = [];
  const waiters: Array<() => void> = [];
  let closed: { code: number; reason: string } | null = null;
  ws.addEventListener("message", (event) => {
    messages.push(typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data as ArrayBuffer));
    for (const wake of waiters.splice(0)) wake();
  });
  ws.addEventListener("close", (event) => {
    closed = { code: event.code, reason: event.reason };
    for (const wake of waiters.splice(0)) wake();
  });
  ws.accept();

  async function until<T>(read: () => T | undefined, timeoutMs = 2_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = read();
      if (value !== undefined) return value;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("timed out waiting for the socket");
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, remaining);
        waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  const frames = () =>
    messages.flatMap((raw) => {
      try {
        return [JSON.parse(raw) as { type: string; event?: ChangeFrame }];
      } catch {
        return [];
      }
    });
  const changes = () => frames().filter((frame) => frame.type === "change");

  return {
    ws,
    messages,
    changes,
    closed: () => closed,
    send: (data: string) => ws.send(data),
    close: () => ws.close(1000, "done"),
    nextChange: (count = 1, timeoutMs?: number) => until(() => (changes().length >= count ? changes()[count - 1].event : undefined), timeoutMs),
    waitFor: (raw: string, timeoutMs?: number) => until(() => (messages.includes(raw) ? raw : undefined), timeoutMs),
    waitClosed: (timeoutMs?: number) => until(() => closed ?? undefined, timeoutMs),
    settle: (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export type ChangeFrame = { table: string; eventType: string; new: Record<string, unknown>; old: Record<string, unknown> };

export type TestSocket = ReturnType<typeof socket>;
