import { purgeExpired } from "../auth/store";
import type { Env } from "../env";
import type { Fetcher } from "../push/message";
import { purgePushHistory } from "../push/store";
import { runPushCron, syncWithNeon } from "./neon-sync";
import { checkExpoReceipts } from "./push-receipts";
import { triggerTrending } from "./trending";
import { remindPendingVotes } from "./vote-reminders";

export type CronJob = (env: Env, clock: () => number) => Promise<unknown>;

export function cronJobs(fetcher: Fetcher): Record<string, CronJob> {
  return {
    "*/5 * * * *": (env, clock) => runPushCron(env, { fetch: fetcher }, clock),
    "17 * * * *": (env, clock) =>
      Promise.all([purgeExpired(env.OPS_DB, clock()), purgePushHistory(env.OPS_DB, clock()), checkExpoReceipts(env, { fetch: fetcher }, clock)]),
    "0 6 * * *": async (env, clock) => {
      const neon = await syncWithNeon(env, fetcher, clock()).catch((error: unknown) => {
        console.error("daily Neon sync failed", error);
        return "failed" as const;
      });
      return { neon, trending: await triggerTrending(env, fetcher) };
    },
    "0 22 * * *": (env, clock) => remindPendingVotes(env, fetcher, clock()),
  };
}
