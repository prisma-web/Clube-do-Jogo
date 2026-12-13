import { createRemoteJWKSet } from "jose";
import { createApp } from "./app";
import { GOOGLE_JWKS_URL } from "./auth/google";
import { purgeExpired } from "./auth/store";
import type { Env } from "./env";

export { RateLimitDO } from "./durable-objects/rate-limit-do";

const app = createApp({
  google: { keys: createRemoteJWKSet(new URL(GOOGLE_JWKS_URL)), fetch: (input, init) => fetch(input, init) },
  now: Date.now,
});

export default {
  fetch: app.fetch,
  scheduled: async (_controller, env) => {
    await purgeExpired(env.OPS_DB, Date.now());
  },
} satisfies ExportedHandler<Env>;
