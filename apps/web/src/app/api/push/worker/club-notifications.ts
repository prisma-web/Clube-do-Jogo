// Phase 2 part of the push worker: meeting reminders and per-person push jobs.
//
// 1. claim_due_meeting_reminders turns due reminders into in-app notifications and queues their
//    push jobs (supabase/migrations/20261127030000_phase2_meetings.sql).
// 2. claim_user_push_jobs hands out the per-person jobs of notification_outbox (reminders,
//    meetings, messages, invites; 20261127010000_phase2_notifications.sql). Each job is sent as
//    web push to the person's browsers and queued for the native (Expo) delivery worker, then
//    closed with complete_user_push_job. A failed job goes back with a backoff (5 attempts).
//
// This module has no imports on purpose: the route wires the real senders, tests pass fakes.

export type PushJobMessage = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

export type ClaimedPushJob = {
  job_id: string;
  recipient_user_id: string;
  club_id: string;
  event_key: string;
  message: unknown;
  attempt: number;
};

type RpcResult = { data: unknown; error: { message: string } | null };

export type ClubNotificationDeps = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<RpcResult>;
  /** Web push to the person's browser subscriptions. Absent when VAPID is not configured. */
  sendWeb?: (message: PushJobMessage, userId: string) => Promise<unknown>;
  /** Queues native deliveries (idempotent per event key). Absent when Expo is not configured. */
  enqueueNative?: (
    eventKey: string,
    message: PushJobMessage,
    userId: string,
  ) => Promise<unknown>;
  now?: () => Date;
  /** Jobs claimed per round and rounds per run. */
  batchSize?: number;
  maxBatches?: number;
  /** Stop claiming new rounds after this many milliseconds. */
  budgetMs?: number;
};

export type ClubNotificationResult = {
  reminders: number;
  jobs: { claimed: number; delivered: number; retried: number };
  channels: { web: boolean; native: boolean };
  errors: string[];
};

function parseMessage(value: unknown): PushJobMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const { title, body, url, tag } = value as Record<string, unknown>;
  if (
    typeof title !== "string" ||
    !title ||
    typeof url !== "string" ||
    !url.startsWith("/")
  )
    return null;
  return {
    title,
    body: typeof body === "string" ? body : "",
    url,
    tag: typeof tag === "string" && tag ? tag : url,
  };
}

function errorCode(error: unknown) {
  return (
    (error instanceof Error ? error.message : String(error)).slice(0, 120) ||
    "delivery_failed"
  );
}

export async function runClubNotificationWorker(
  deps: ClubNotificationDeps,
): Promise<ClubNotificationResult> {
  const now = deps.now ?? (() => new Date());
  const started = now().getTime();
  const result: ClubNotificationResult = {
    reminders: 0,
    jobs: { claimed: 0, delivered: 0, retried: 0 },
    channels: {
      web: Boolean(deps.sendWeb),
      native: Boolean(deps.enqueueNative),
    },
    errors: [],
  };

  // In-app reminders are created even when no push channel is configured.
  const reminders = await deps.rpc("claim_due_meeting_reminders", {
    as_of: now().toISOString(),
  });
  if (reminders.error) result.errors.push("claim_due_meeting_reminders");
  else result.reminders = Number(reminders.data ?? 0);

  // Without a channel the jobs stay queued; the database cancels them after a day.
  if (!deps.sendWeb && !deps.enqueueNative) return result;

  const batchSize = deps.batchSize ?? 50;
  for (let round = 0; round < (deps.maxBatches ?? 10); round++) {
    if (
      deps.budgetMs !== undefined &&
      now().getTime() - started > deps.budgetMs
    )
      break;
    const claimed = await deps.rpc("claim_user_push_jobs", {
      target_limit: batchSize,
    });
    if (claimed.error) {
      result.errors.push("claim_user_push_jobs");
      break;
    }
    const jobs = (
      Array.isArray(claimed.data) ? claimed.data : []
    ) as ClaimedPushJob[];
    if (!jobs.length) break;
    result.jobs.claimed += jobs.length;
    await Promise.all(
      jobs.map(async (job) => {
        const message = parseMessage(job.message);
        let failure: string | null = message ? null : "invalid_message";
        if (message) {
          // Both channels are attempted; either failing sends the job back for a retry. A
          // retry may repeat a web push that had succeeded, never a native one (deduplicated).
          const outcomes = await Promise.allSettled([
            deps.sendWeb
              ? deps.sendWeb(message, job.recipient_user_id)
              : Promise.resolve(),
            deps.enqueueNative
              ? deps.enqueueNative(
                  job.event_key,
                  message,
                  job.recipient_user_id,
                )
              : Promise.resolve(),
          ]);
          const rejected = outcomes.find(
            (outcome) => outcome.status === "rejected",
          ) as PromiseRejectedResult | undefined;
          if (rejected) failure = errorCode(rejected.reason);
        }
        // A malformed job can never succeed: close it instead of retrying.
        const delivered = failure === null || failure === "invalid_message";
        const closed = await deps.rpc("complete_user_push_job", {
          target_job: job.job_id,
          delivered,
          error_code: failure,
        });
        if (closed.error) result.errors.push("complete_user_push_job");
        else if (failure === null) result.jobs.delivered += 1;
        else if (!delivered) result.jobs.retried += 1;
      }),
    );
    if (jobs.length < batchSize) break;
  }
  return result;
}
