import { Hono } from "hono";
import { cors } from "hono/cors";
import { authRoutes, type AuthDeps } from "./auth/routes";
import { signingKeys } from "./auth/tokens";
import type { AppEnv } from "./env";

export function createApp(deps: AuthDeps) {
  const app = new Hono<AppEnv>();
  app.use(
    "/v1/*",
    cors({
      origin: (origin, c) => (origin === c.env.WEB_ORIGIN ? origin : null),
      credentials: true,
      allowMethods: ["GET", "POST"],
      allowHeaders: ["authorization", "content-type"],
    }),
  );
  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/.well-known/jwks.json", async (c) => {
    const { jwks } = await signingKeys(c.env);
    c.header("cache-control", "public, max-age=3600");
    return c.json(jwks);
  });
  app.route("/v1/auth", authRoutes(deps));
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "internal" }, 500);
  });
  return app;
}
