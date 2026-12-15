import { createRemoteJWKSet } from "jose";
import { createApp } from "./app";
import { resendSender } from "./auth/email";
import { GOOGLE_JWKS_URL } from "./auth/google";
import { cronJobs } from "./cron/schedule";
import type { Env } from "./env";

export { RateLimitDO } from "./durable-objects/rate-limit-do";
export { ClubDO } from "./realtime/club-do";
export { GotyDO } from "./realtime/goty-do";
export { UserDO } from "./realtime/user-do";

const outbound = (input: string, init: RequestInit) => fetch(input, init);

const app = createApp({
  google: { keys: createRemoteJWKSet(new URL(GOOGLE_JWKS_URL)), fetch: (input, init) => fetch(input, init) },
  fetch: outbound,
  email: (env) => resendSender(env, outbound),
  now: Date.now,
});

const jobs = cronJobs(outbound);

export default {
  fetch: app.fetch,
  scheduled: async (controller, env) => {
    const job = jobs[controller.cron];
    if (!job) throw new Error(`no job for cron "${controller.cron}"`);
    const result = await job(env, Date.now);
    console.log(JSON.stringify({ cron: controller.cron, result }));
  },
} satisfies ExportedHandler<Env>;
