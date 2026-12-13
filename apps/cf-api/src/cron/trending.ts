import type { Env } from "../env";
import type { Fetcher } from "../push/message";

const REQUEST_TIMEOUT_MS = 150_000;

export async function triggerTrending(env: Env, fetcher: Fetcher): Promise<"skipped" | "refreshed"> {
  if (!env.TRENDING_CRON_URL) {
    console.log("trending: TRENDING_CRON_URL is not set, skipping");
    return "skipped";
  }
  if (!env.TRENDING_CRON_SECRET) throw new Error("trending: TRENDING_CRON_SECRET must be set with TRENDING_CRON_URL");
  if (new URL(env.TRENDING_CRON_URL).protocol !== "https:") throw new Error("trending: TRENDING_CRON_URL must be https");
  const response = await fetcher(env.TRENDING_CRON_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${env.TRENDING_CRON_SECRET}` },
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`trending: refresh answered HTTP ${response.status}`);
  return "refreshed";
}
