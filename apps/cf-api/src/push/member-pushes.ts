import { eq, rowsOf, type Postgrest, type PostgrestResult, type PostgrestRow } from "../realtime/postgrest";
import { parsePushMessage } from "./message";
import { queuePushes, type MemberPush } from "./store";

const JOBS_PER_CLAIM = 100;
const MAX_CLAIMS = 2;
const MAX_TITLE = 200;
const MAX_BODY = 500;
const OPEN_STATES = "in.(user_pending,user_retry,user_sending)";

export type DrainResult = { queued: number; waiting: boolean };

export function accepted(result: PostgrestResult, what: string): PostgrestResult {
  if (!result.ok) throw new Error(`${what} answered ${result.status}`);
  return result;
}

const clip = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : value);

const aboutMeeting = (kind: unknown) => typeof kind === "string" && kind.startsWith("meeting_");

function delivery(job: PostgrestRow): MemberPush[] {
  const raw = (job.message ?? {}) as Record<string, unknown>;
  const message = parsePushMessage({ ...raw, title: clip(raw.title, MAX_TITLE), body: clip(raw.body, MAX_BODY) });
  return message ? [{ eventKey: String(job.event_key), userId: String(job.recipient_user_id), message, priority: aboutMeeting(raw.kind) ? "urgent" : "normal" }] : [];
}

async function pushesWaiting(neon: Postgrest): Promise<boolean> {
  const query = new URLSearchParams({ select: "id", recipient_user_id: "not.is.null", state: OPEN_STATES, limit: "1" });
  return rowsOf(accepted(await neon.call("GET", "notification_outbox", { query }), "notification_outbox").body).length > 0;
}

export async function queueMemberPushes(db: D1Database, neon: Postgrest, now: number): Promise<DrainResult> {
  let queued = 0;
  for (let round = 0; round < MAX_CLAIMS; round += 1) {
    const claimed = accepted(await neon.rpc("claim_user_push_jobs", { target_limit: JOBS_PER_CLAIM }), "claim_user_push_jobs");
    const jobs = rowsOf(claimed.body);
    if (!jobs.length) break;
    queued += await queuePushes(db, jobs.flatMap(delivery), now);
    const query = new URLSearchParams({ id: `in.(${jobs.map((job) => job.job_id).join(",")})`, state: eq("user_sending") });
    accepted(await neon.call("PATCH", "notification_outbox", { query, body: { state: "sent", lease_until: null, last_error: null } }), "notification_outbox");
    if (jobs.length < JOBS_PER_CLAIM) break;
  }
  return { queued, waiting: await pushesWaiting(neon) };
}
