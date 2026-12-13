import type { Env } from "../env";
import type { Fetcher } from "../push/message";

const REQUEST_TIMEOUT_MS = 150_000;
const PRIVATE_SUFFIXES = [".localhost", ".local", ".internal"];

function isPublicHttpsUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const host = url.hostname.replace(/\.+$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  if (host.startsWith("[") || /^[\d.]+$/.test(host) || !host.includes(".")) return false;
  return !PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export async function triggerTrending(env: Env, fetcher: Fetcher): Promise<"skipped" | "refreshed"> {
  if (!env.TRENDING_CRON_URL) {
    console.log("trending: TRENDING_CRON_URL is not set, skipping");
    return "skipped";
  }
  if (!env.TRENDING_CRON_SECRET) throw new Error("trending: TRENDING_CRON_SECRET must be set with TRENDING_CRON_URL");
  if (!isPublicHttpsUrl(env.TRENDING_CRON_URL)) throw new Error("trending: TRENDING_CRON_URL must be a public https URL");
  const response = await fetcher(env.TRENDING_CRON_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${env.TRENDING_CRON_SECRET}` },
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`trending: refresh answered HTTP ${response.status}`);
  return "refreshed";
}
