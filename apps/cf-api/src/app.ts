import { Hono } from "hono";
import { cors } from "hono/cors";
import { authRoutes, type AuthDeps } from "./auth/routes";
import { signingKeys } from "./auth/tokens";
import type { AppEnv } from "./env";
import { clientIp, edgeLimit } from "./middleware/rate-limit";
import { catalogCacheRoutes } from "./routes/catalog-cache";
import { limitRoutes } from "./routes/limits";
import { pushRoutes, type PushDeps } from "./routes/push";
import { realtimeRoutes, realtimeSocket, type RealtimeDeps } from "./routes/realtime";
import { realtimeWriteRoutes } from "./routes/realtime-writes";

export type AppDeps = AuthDeps & PushDeps & RealtimeDeps;

export function createApp(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  app.get("/v1/realtime/ws/:scope/:target", edgeLimit("ANON_LIMITER", clientIp), realtimeSocket(deps));
  app.use(
    "/v1/*",
    cors({
      origin: (origin, c) => (origin === c.env.WEB_ORIGIN ? origin : null),
      credentials: true,
      allowMethods: ["GET", "POST", "DELETE"],
      allowHeaders: ["authorization", "content-type"],
      exposeHeaders: ["retry-after", "x-catalog-cache"],
      maxAge: 7200,
    }),
  );
  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/.well-known/jwks.json", async (c) => {
    const { jwks } = await signingKeys(c.env);
    c.header("cache-control", "public, max-age=3600");
    return c.json(jwks);
  });
  app.route("/v1/auth", authRoutes(deps));
  app.route("/v1/catalog", catalogCacheRoutes(deps));
  app.route("/v1/limits", limitRoutes());
  app.route("/v1/push", pushRoutes(deps));
  app.route("/v1/realtime/writes", realtimeWriteRoutes(deps));
  app.route("/v1/realtime", realtimeRoutes(deps));
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "internal" }, 500);
  });
  return app;
}
