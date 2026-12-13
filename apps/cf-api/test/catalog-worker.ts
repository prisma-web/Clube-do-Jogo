import { build } from "esbuild";
import { Log, LogLevel, Miniflare } from "miniflare";

export const API = "https://api.test";

export type Outbound = (request: Request) => Response | Promise<Response>;

const bundle = await build({
  entryPoints: [new URL("../src/index.ts", import.meta.url).pathname],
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

export function startCatalogWorker(outbound: Outbound, options: { catalogOrigin: string; anonLimit: number }) {
  const text = (value: string) => ({ type: "text" as const, value });
  const durableObject = (exportName: string) => ({ type: "durable-object" as const, worker: "api", exportName });
  return new Miniflare({
    ...(process.env.MF_DEBUG ? { log: new Log(LogLevel.DEBUG) } : {}),
    workers: [
      {
        config: {
          name: "api",
          compatibilityDate: "2026-12-01",
          manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: bundle.outputFiles[0].text } } },
          env: {
            JWT_ISSUER: text(API),
            JWT_AUDIENCE: text("authenticated"),
            WEB_ORIGIN: text("https://web.test"),
            MOBILE_SCHEMES: text("clubedojogo"),
            GOOGLE_CLIENT_ID: text("google-client-id"),
            GOOGLE_CLIENT_SECRET: text("google-secret"),
            JWT_SIGNING_KEY: text("{}"),
            CATALOG_ORIGIN: text(options.catalogOrigin),
            OPS_DB: { type: "d1", id: "ops" },
            READ_LIMITER: { type: "rate-limit", namespace: "1001", simple: { limit: 10_000, period: 60 } },
            ANON_LIMITER: { type: "rate-limit", namespace: "1002", simple: { limit: options.anonLimit, period: 60 } },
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
            handler: async (request) => (await outbound(new Request(request.url, { method: request.method, headers: [...request.headers] }))) as never,
          },
        },
      },
    ],
  });
}
