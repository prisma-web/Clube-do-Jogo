import type { Env } from "../env";
import { EXPO_MESSAGES_PER_REQUEST, sendExpoPush } from "../push/expo-push";
import type { DeliveryOutcome, Fetcher, PushMessage } from "../push/message";
import { TARGET_TABLES, type Channel } from "../push/store";
import { sendWebPush, vapidKeys } from "../push/web-push";

export const DELIVERIES_PER_TICK = { web: 10, expo: EXPO_MESSAGES_PER_REQUEST } as const satisfies Record<Channel, number>;
export const LEASE_MS = 120_000;
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000] as const;

export type PushWorkerDeps = { fetch: Fetcher; limits?: Record<Channel, number> };

export type TickResult = { claimed: number; sent: number; retried: number; failed: number; dead: number };

type ClaimedRow = {
  id: string;
  channel: Channel;
  user_id: string;
  target_id: string;
  payload_json: string;
  attempts: number;
  max_attempts: number;
  active: number;
  target_version: number | null;
  endpoint: string | null;
  p256dh: string | null;
  auth: string | null;
  expo_push_token: string | null;
};

function claimStatements(db: D1Database, now: number, token: string, limits: Record<Channel, number>): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE push_outbox SET status = 'dead', last_error = coalesce(last_error, 'lease_expired'),
           lease_until = NULL, lease_token = NULL, updated_at = ?1
         WHERE status = 'leased' AND lease_until <= ?1 AND attempts >= max_attempts`,
      )
      .bind(now),
    db
      .prepare(
        `UPDATE push_outbox SET status = 'leased', lease_until = ?1 + ?2, lease_token = ?3, attempts = attempts + 1, updated_at = ?1
         WHERE id IN (
           SELECT id FROM (
             SELECT id, channel, row_number() OVER (PARTITION BY channel ORDER BY urgent DESC, due, id) AS place FROM (
               SELECT id, channel, urgent, next_attempt_at AS due FROM push_outbox WHERE status = 'pending' AND next_attempt_at <= ?1
               UNION ALL
               SELECT id, channel, urgent, lease_until AS due FROM push_outbox WHERE status = 'leased' AND lease_until <= ?1
             )
           ) WHERE place <= CASE channel WHEN 'web' THEN ?4 ELSE ?5 END
         )`,
      )
      .bind(now, LEASE_MS, token, limits.web, limits.expo),
    db
      .prepare(
        `SELECT o.id, o.channel, o.user_id, o.target_id, o.payload_json, o.attempts, o.max_attempts,
           s.endpoint, s.p256dh, s.auth, n.expo_push_token,
           CASE o.channel WHEN 'web' THEN s.version ELSE n.version END AS target_version,
           CASE o.channel
             WHEN 'web' THEN s.id IS NOT NULL AND s.disabled_at IS NULL AND s.user_id = o.user_id
             ELSE n.id IS NOT NULL AND n.disabled_at IS NULL AND n.user_id = o.user_id
           END AS active
         FROM push_outbox o
         LEFT JOIN push_subscriptions s ON o.channel = 'web' AND s.id = o.target_id
         LEFT JOIN native_push_installations n ON o.channel = 'expo' AND n.id = o.target_id
         WHERE o.lease_token = ?1
         ORDER BY o.next_attempt_at, o.id`,
      )
      .bind(token),
  ];
}

type Settlement = {
  id: string;
  status: "sent" | "pending" | "failed" | "dead";
  error: string | null;
  nextAttemptAt: number | null;
  ticketId?: string;
  token?: string;
};

const TALLIES = { sent: "sent", pending: "retried", failed: "failed", dead: "dead" } as const satisfies Record<Settlement["status"], keyof TickResult>;

function settlement({ id, attempts, max_attempts, expo_push_token }: ClaimedRow, outcome: DeliveryOutcome, now: number): Settlement {
  if (outcome.kind === "sent") {
    const receipt = outcome.ticketId && expo_push_token ? { ticketId: outcome.ticketId, token: expo_push_token } : {};
    return { id, status: "sent", error: null, nextAttemptAt: null, ...receipt };
  }
  if (outcome.kind === "retry" && attempts < max_attempts) {
    return { id, status: "pending", error: outcome.error, nextAttemptAt: now + RETRY_DELAYS_MS[Math.min(attempts, RETRY_DELAYS_MS.length) - 1] };
  }
  return { id, status: outcome.kind === "failed" ? "failed" : "dead", error: outcome.error, nextAttemptAt: null };
}

function settle(db: D1Database, settlements: Settlement[], token: string, startedAt: number, now: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE push_outbox SET status = v.value ->> 'status', last_error = v.value ->> 'error',
         next_attempt_at = coalesce(v.value ->> 'nextAttemptAt', next_attempt_at),
         sent_at = CASE v.value ->> 'status' WHEN 'sent' THEN ?4 ELSE sent_at END,
         expo_ticket_id = v.value ->> 'ticketId', expo_push_token = v.value ->> 'token',
         lease_until = NULL, lease_token = NULL, updated_at = ?3
       FROM json_each(?1) v
       WHERE push_outbox.id = v.value ->> 'id' AND push_outbox.status = 'leased' AND push_outbox.lease_token = ?2
       RETURNING push_outbox.status`,
    )
    .bind(JSON.stringify(settlements), token, now, startedAt);
}

function disableGoneTargets(db: D1Database, channel: Channel, gone: ClaimedRow[], token: string, now: number): D1PreparedStatement[] {
  const rows = gone.filter((row) => row.channel === channel);
  if (!rows.length) return [];
  return [
    db
      .prepare(
        `UPDATE ${TARGET_TABLES[channel]} AS t SET disabled_at = ?3, updated_at = ?3, version = version + 1
         FROM json_each(?1) v
         WHERE t.id = v.value ->> 'target_id' AND t.user_id = v.value ->> 'user_id' AND t.version = v.value ->> 'target_version' AND t.disabled_at IS NULL
           AND EXISTS (SELECT 1 FROM push_outbox o WHERE o.id = v.value ->> 'id' AND o.status = 'leased' AND o.lease_token = ?2 AND o.lease_until > ?3)`,
      )
      .bind(JSON.stringify(rows.map(({ id, target_id, user_id, target_version }) => ({ id, target_id, user_id, target_version }))), token, now),
  ];
}

async function deliver(env: Env, deps: PushWorkerDeps, rows: ClaimedRow[], now: number): Promise<DeliveryOutcome[]> {
  const outcomes: DeliveryOutcome[] = rows.map(() => ({ kind: "gone", error: "target_inactive" }));
  const vapid = vapidKeys(env);
  const expo: { index: number; token: string; message: PushMessage }[] = [];
  const web: Promise<void>[] = [];
  rows.forEach((row, index) => {
    if (!row.active) return;
    if (row.channel === "expo" && row.expo_push_token) {
      expo.push({ index, token: row.expo_push_token, message: JSON.parse(row.payload_json) as PushMessage });
      return;
    }
    if (row.channel !== "web" || !row.endpoint || !row.p256dh || !row.auth) return;
    if (!vapid) {
      outcomes[index] = { kind: "retry", error: "vapid_unconfigured" };
      return;
    }
    const target = { endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth };
    web.push(sendWebPush(deps.fetch, target, row.payload_json, vapid, now).then((outcome) => void (outcomes[index] = outcome)));
  });
  const [expoOutcomes] = await Promise.all([sendExpoPush(deps.fetch, expo, env.EXPO_ACCESS_TOKEN), ...web]);
  expo.forEach(({ index }, position) => {
    outcomes[index] = expoOutcomes[position];
  });
  return outcomes;
}

export async function runPushTick(env: Env, deps: PushWorkerDeps, clock: () => number): Promise<TickResult> {
  const db = env.OPS_DB;
  const now = clock();
  const token = crypto.randomUUID();
  const results = await db.batch(claimStatements(db, now, token, deps.limits ?? DELIVERIES_PER_TICK));
  const rows = results[results.length - 1].results as ClaimedRow[];
  const tally: TickResult = { claimed: rows.length, sent: 0, retried: 0, failed: 0, dead: 0 };
  if (!rows.length) return tally;

  const outcomes = await deliver(env, deps, rows, now);
  const finishedAt = clock();
  const gone = rows.filter((_, index) => outcomes[index].kind === "gone");
  const settled = await db.batch<{ status: Settlement["status"] }>([
    ...disableGoneTargets(db, "web", gone, token, finishedAt),
    ...disableGoneTargets(db, "expo", gone, token, finishedAt),
    settle(
      db,
      rows.map((row, index) => settlement(row, outcomes[index], finishedAt)),
      token,
      now,
      finishedAt,
    ),
  ]);
  for (const { status } of settled[settled.length - 1].results) tally[TALLIES[status]] += 1;
  return tally;
}
