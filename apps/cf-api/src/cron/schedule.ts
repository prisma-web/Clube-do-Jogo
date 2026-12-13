import { purgeExpired } from "../auth/store";
import type { Env } from "../env";
import type { Fetcher } from "../push/message";
import { purgePushHistory } from "../push/store";
import { runPushTick } from "./push-worker";
import { triggerTrending } from "./trending";

export type CronJob = (env: Env, clock: () => number) => Promise<unknown>;

export function cronJobs(fetcher: Fetcher): Record<string, CronJob> {
  return {
    "*/5 * * * *": (env, clock) => runPushTick(env, { fetch: fetcher }, clock),
    "17 * * * *": (env, clock) => Promise.all([purgeExpired(env.OPS_DB, clock()), purgePushHistory(env.OPS_DB, clock())]),
    "0 6 * * *": (env) => triggerTrending(env, fetcher),
  };
}
