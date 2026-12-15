import type { PushMessage } from "./push";

const ATTEMPTS = 2;
const TIMEOUT_MS = 5_000;
const RECIPIENTS_PER_REQUEST = 1000;

let missingLogged = false;

export function workerPushConfigured(): boolean {
  if (process.env.PUSH_ENQUEUE_SECRET) return true;
  if (!missingLogged) console.error("PUSH_ENQUEUE_SECRET is not set: in Cloudflare mode the Worker sends every push, and it refuses this site without it.");
  missingLogged = true;
  return false;
}

async function handOver(url: string, body: string): Promise<number> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.PUSH_ENQUEUE_SECRET}`, "content-type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (response?.ok) return Number(((await response.json().catch(() => null)) as { queued?: unknown } | null)?.queued ?? 0);
    if (attempt === ATTEMPTS || (response && response.status < 500)) throw new Error(`cf-api push enqueue ${response?.status ?? "unreachable"}`);
  }
}

export async function enqueueOnWorker(apiUrl: string, eventKey: string, message: PushMessage, userIds: string[]) {
  if (!workerPushConfigured()) return { queued: 0, configured: false };
  let queued = 0;
  for (let start = 0; start < userIds.length; start += RECIPIENTS_PER_REQUEST)
    queued += await handOver(`${apiUrl}/v1/push/enqueue`, JSON.stringify({ eventKey, message, userIds: userIds.slice(start, start + RECIPIENTS_PER_REQUEST) }));
  return { queued, configured: true };
}
