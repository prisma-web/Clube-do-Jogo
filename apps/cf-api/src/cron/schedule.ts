import { purgeExpired } from "../auth/store";
import type { Env } from "../env";
import type { Fetcher } from "../push/message";
import { purgePushHistory } from "../push/store";
import { runPushTick } from "./push-worker";
import { triggerTrending } from "./trending";

export type CronJob = (env: Env, now: number) => Promise<unknown>;

export function cronJobs(fetcher: Fetcher): Record<string, CronJob> {
  return {
    "*/5 * * * *": (env, now) => runPushTick(env, { fetch: fetcher }, now),
    "17 * * * *": (env, now) => Promise.all([purgeExpired(env.OPS_DB, now), purgePushHistory(env.OPS_DB, now)]),
    "0 6 * * *": (env) => triggerTrending(env, fetcher),
  };
}
