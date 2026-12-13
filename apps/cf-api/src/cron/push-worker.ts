import type { Env } from "../env";
import { sendExpoPush } from "../push/expo-push";
import type { DeliveryOutcome, Fetcher, PushMessage } from "../push/message";
import { NEW_ID, TARGET_TABLES, type Channel } from "../push/store";
import { sendWebPush, vapidKeys } from "../push/web-push";

export const MAX_DELIVERIES_PER_TICK = 10;
export const REMINDERS_PER_TICK = 50;
export const LEASE_MS = 120_000;
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000] as const;

export type PushWorkerDeps = { fetch: Fetcher; maxDeliveries?: number };

export type TickResult = { reminders: number; claimed: number; sent: number; retried: number; failed: number; dead: number };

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

const DUE_REMINDERS = `SELECT id FROM meeting_reminders
  WHERE sent_at IS NULL AND canceled_at IS NULL AND remind_at <= ?1
  ORDER BY remind_at, id LIMIT ?2`;

function materializeReminders(db: D1Database, now: number, channels: readonly Channel[]): D1PreparedStatement[] {
  const inserts = channels.map((channel) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO push_outbox (id, event_key, channel, user_id, target_id, reminder_id, payload_json, next_attempt_at, created_at, updated_at)
         SELECT ${NEW_ID}, 'reminder:' || r.id, '${channel}', r.user_id, t.id, r.id,
           json_object('title', r.title, 'body', r.body, 'url', r.url, 'tag', 'club:' || r.club_id || ':meeting:' || r.meeting_id),
           ?1, ?1, ?1
         FROM meeting_reminders r JOIN ${TARGET_TABLES[channel]} t ON t.user_id = r.user_id AND t.disabled_at IS NULL
         WHERE r.id IN (${DUE_REMINDERS})`,
      )
      .bind(now, REMINDERS_PER_TICK),
  );
  return [
    ...inserts,
    db.prepare(`UPDATE meeting_reminders SET sent_at = ?1 WHERE id IN (${DUE_REMINDERS}) RETURNING id`).bind(now, REMINDERS_PER_TICK),
  ];
}

function claimStatements(db: D1Database, now: number, token: string, limit: number): D1PreparedStatement[] {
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
             SELECT id, next_attempt_at AS due FROM push_outbox WHERE status = 'pending' AND next_attempt_at <= ?1
             UNION ALL
             SELECT id, lease_until AS due FROM push_outbox WHERE status = 'leased' AND lease_until <= ?1
           ) ORDER BY due, id LIMIT ?4
         )`,
      )
      .bind(now, LEASE_MS, token, limit),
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

type Tally = Exclude<keyof TickResult, "reminders" | "claimed">;

const LEASE_HELD = "status = 'leased' AND lease_token = ?2 AND lease_until > ?3";

function disableGoneTarget(db: D1Database, row: ClaimedRow, token: string, now: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE ${TARGET_TABLES[row.channel]} SET disabled_at = ?3, updated_at = ?3, version = version + 1
       WHERE id = ?4 AND user_id = ?5 AND version = ?6 AND disabled_at IS NULL
         AND EXISTS (SELECT 1 FROM push_outbox WHERE id = ?1 AND ${LEASE_HELD})`,
    )
    .bind(row.id, token, now, row.target_id, row.user_id, row.target_version);
}

function finish(db: D1Database, row: ClaimedRow, outcome: DeliveryOutcome, token: string, now: number): { tally: Tally; statements: D1PreparedStatement[] } {
  const owned = "WHERE id = ?1 AND status = 'leased' AND lease_token = ?2 RETURNING id";
  const release = "lease_until = NULL, lease_token = NULL, updated_at = ?3";
  if (outcome.kind === "sent") {
    return {
      tally: "sent",
      statements: [db.prepare(`UPDATE push_outbox SET status = 'sent', sent_at = ?3, last_error = NULL, ${release} ${owned}`).bind(row.id, token, now)],
    };
  }
  if (outcome.kind === "retry" && row.attempts < row.max_attempts) {
    const delay = RETRY_DELAYS_MS[Math.min(row.attempts, RETRY_DELAYS_MS.length) - 1];
    return {
      tally: "retried",
      statements: [
        db
          .prepare(`UPDATE push_outbox SET status = 'pending', next_attempt_at = ?3 + ?4, last_error = ?5, ${release} ${owned}`)
          .bind(row.id, token, now, delay, outcome.error),
      ],
    };
  }
  const status = outcome.kind === "failed" ? "failed" : "dead";
  const settle = db.prepare(`UPDATE push_outbox SET status = '${status}', last_error = ?4, ${release} ${owned}`).bind(row.id, token, now, outcome.error);
  return { tally: status, statements: outcome.kind === "gone" ? [disableGoneTarget(db, row, token, now), settle] : [settle] };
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
  const channels: readonly Channel[] = vapidKeys(env) ? ["web", "expo"] : ["expo"];
  const results = await db.batch([
    ...materializeReminders(db, now, channels),
    ...claimStatements(db, now, token, deps.maxDeliveries ?? MAX_DELIVERIES_PER_TICK),
  ]);
  const reminders = results[channels.length].results.length;
  const rows = results[results.length - 1].results as ClaimedRow[];
  const tally: TickResult = { reminders, claimed: rows.length, sent: 0, retried: 0, failed: 0, dead: 0 };
  if (!rows.length) return tally;

  const outcomes = await deliver(env, deps, rows, now);
  const finishedAt = clock();
  const settlements = rows.map((row, index) => finish(db, row, outcomes[index], token, finishedAt));
  const settled = await db.batch(settlements.flatMap(({ statements }) => statements));
  let position = 0;
  for (const { tally: kind, statements } of settlements) {
    position += statements.length;
    if (settled[position - 1].results.length) tally[kind] += 1;
  }
  return tally;
}
