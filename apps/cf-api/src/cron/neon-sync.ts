import { serviceDatabase } from "../auth/ensure-profile";
import type { Env } from "../env";
import { accepted, queueMemberPushes } from "../push/member-pushes";
import type { Fetcher } from "../push/message";
import { armReminderWakes, armWake, clearWakes, takeDueWakes } from "../push/neon-wakes";
import { deliver } from "../realtime/deliver";
import { createdNotifications, since } from "../realtime/notifications";
import { eq, rowsOf } from "../realtime/postgrest";
import { runPushTick, type PushWorkerDeps, type TickResult } from "./push-worker";

const REMINDERS_PER_CLAIM = 2000;
const MAX_MEETINGS = 1000;
const REMINDER_KINDS = "in.(meeting_reminder,meeting_rsvp_reminder)";

export type NeonSync = { reminders: number; queued: number; waiting: boolean };

async function drainNeon(env: Env, fetch: Fetcher, now: number, wakes: readonly string[]): Promise<NeonSync | "skipped"> {
  const neon = await serviceDatabase(env, fetch, now);
  if (!neon) return "skipped";
  const as_of = new Date(now).toISOString();
  const claimed = accepted(await neon.rpc("claim_due_meeting_reminders", { as_of, target_limit: REMINDERS_PER_CLAIM }), "claim_due_meeting_reminders");
  const reminders = Number(claimed.body ?? 0);
  if (reminders > 0) {
    await createdNotifications(neon, { kind: REMINDER_KINDS, created_at: since(now) })
      .then((bells) => deliver(env, bells))
      .catch((error: unknown) => console.error("reminder broadcast failed", error));
  }
  const { queued, waiting } = await queueMemberPushes(env.OPS_DB, neon, now);
  const query = new URLSearchParams({ select: "id,status,starts_at", status: eq("scheduled"), starts_at: `gt.${as_of}`, order: "starts_at.asc", limit: String(MAX_MEETINGS) });
  const meetings = accepted(await neon.call("GET", "club_meetings", { query }), "club_meetings");
  await armReminderWakes(env.OPS_DB, rowsOf(meetings.body), now);
  if (!waiting) await clearWakes(env.OPS_DB, wakes);
  return { reminders, queued, waiting };
}

export async function syncWithNeon(env: Env, fetch: Fetcher, now: number): Promise<NeonSync | "skipped"> {
  const wake = env.POSTGREST_URL ? await armWake(env.OPS_DB, "sync", now) : null;
  return drainNeon(env, fetch, now, wake ? [wake] : []);
}

async function serveDueWakes(env: Env, fetch: Fetcher, now: number): Promise<number> {
  const wakes = await takeDueWakes(env.OPS_DB, now);
  if (!wakes.length) return 0;
  try {
    await drainNeon(env, fetch, now, wakes);
  } catch (error) {
    console.error("Neon sync failed; its wakes stay for a later tick", error);
  }
  return wakes.length;
}

export async function runPushCron(env: Env, deps: PushWorkerDeps, clock: () => number): Promise<TickResult & { wakes: number }> {
  const wakes = await serveDueWakes(env, deps.fetch, clock());
  return { wakes, ...(await runPushTick(env, deps, clock)) };
}
