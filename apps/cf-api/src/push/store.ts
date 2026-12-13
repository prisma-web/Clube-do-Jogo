import type { PushMessage } from "./message";

export const HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const DISABLED_TARGET_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const STATE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export type Channel = "web" | "expo";
export type NativePlatform = "android" | "ios";

export const NEW_ID = "lower(hex(randomblob(16)))";

export const TARGET_TABLES = {
  web: "push_subscriptions",
  expo: "native_push_installations",
} as const satisfies Record<Channel, string>;

export type SubscribeOutcome = "saved" | "owned_by_other";

export async function upsertSubscription(
  db: D1Database,
  input: { userId: string; endpoint: string; p256dh: string; auth: string; userAgent: string | null },
  now: number,
): Promise<SubscribeOutcome> {
  const saved = await db
    .prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
       VALUES (${NEW_ID}, ?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, updated_at = excluded.updated_at, disabled_at = NULL
       WHERE push_subscriptions.user_id = excluded.user_id
          OR push_subscriptions.disabled_at IS NOT NULL
          OR (push_subscriptions.p256dh = excluded.p256dh AND push_subscriptions.auth = excluded.auth)
       RETURNING id`,
    )
    .bind(input.userId, input.endpoint, input.p256dh, input.auth, input.userAgent, now)
    .first();
  return saved ? "saved" : "owned_by_other";
}

export async function disableSubscription(db: D1Database, userId: string, endpoint: string, now: number): Promise<boolean> {
  const row = await db
    .prepare(`UPDATE push_subscriptions SET disabled_at = ?3, updated_at = ?3 WHERE endpoint = ?2 AND user_id = ?1 AND disabled_at IS NULL RETURNING id`)
    .bind(userId, endpoint, now)
    .first();
  return Boolean(row);
}

export async function subscriptionStatus(db: D1Database, userId: string, endpoint: string | null) {
  const row = await db
    .prepare(
      `SELECT count(*) AS count, coalesce(max(endpoint = ?2), 0) AS owned
       FROM push_subscriptions WHERE user_id = ?1 AND disabled_at IS NULL`,
    )
    .bind(userId, endpoint)
    .first<{ count: number; owned: number }>();
  const count = row?.count ?? 0;
  return { subscribed: count > 0, count, owned: row?.owned === 1 };
}

export type InstallationInput = {
  userId: string;
  installationId: string;
  expoPushToken: string;
  platform: NativePlatform;
  appVersion: string | null;
};

export async function registerInstallation(db: D1Database, input: InstallationInput, now: number) {
  const [previous, transferred] = await db.batch<{ expo_push_token?: string }>([
    db
      .prepare(`SELECT expo_push_token FROM native_push_installations WHERE user_id = ?1 AND installation_id = ?2 AND disabled_at IS NULL`)
      .bind(input.userId, input.installationId),
    db
      .prepare(
        `UPDATE native_push_installations SET disabled_at = ?4, updated_at = ?4
         WHERE (installation_id = ?2 OR expo_push_token = ?3) AND user_id <> ?1 AND disabled_at IS NULL
         RETURNING id`,
      )
      .bind(input.userId, input.installationId, input.expoPushToken, now),
    db
      .prepare(
        `INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, app_version, created_at, updated_at)
         VALUES (${NEW_ID}, ?1, ?2, ?3, ?4, ?5, ?6, ?6)
         ON CONFLICT (user_id, installation_id) DO UPDATE SET
           expo_push_token = excluded.expo_push_token, platform = excluded.platform, app_version = excluded.app_version,
           updated_at = excluded.updated_at, disabled_at = NULL`,
      )
      .bind(input.userId, input.installationId, input.expoPushToken, input.platform, input.appVersion, now),
  ]);
  const previousToken = previous.results[0]?.expo_push_token;
  return {
    linkedAt: new Date(now).toISOString(),
    rotated: previousToken !== undefined && previousToken !== input.expoPushToken,
    transferred: transferred.results.length > 0,
  };
}

export async function unlinkInstallation(db: D1Database, userId: string, installationId: string, expoPushToken: string, now: number) {
  const row = await db
    .prepare(
      `UPDATE native_push_installations SET disabled_at = ?4, updated_at = ?4
       WHERE user_id = ?1 AND installation_id = ?2 AND expo_push_token = ?3 AND disabled_at IS NULL
       RETURNING id`,
    )
    .bind(userId, installationId, expoPushToken, now)
    .first();
  return Boolean(row);
}

export type EnqueueInput = {
  eventKey: string;
  message: PushMessage;
  userIds: string[];
  channels: Channel[];
  state?: { key: string; value: string | null };
};

function fanOut(db: D1Database, channel: Channel, input: EnqueueInput, now: number): D1PreparedStatement {
  const prefix = input.state ? `?1 || ':' || (SELECT sequence FROM push_state WHERE state_key = ?5)` : "?1";
  const gate = input.state ? `AND EXISTS (SELECT 1 FROM push_state WHERE state_key = ?5 AND updated_at = ?4 AND value_text IS ?6)` : "";
  return db
    .prepare(
      `INSERT OR IGNORE INTO push_outbox (id, dedupe_key, channel, user_id, target_id, payload_json, next_attempt_at, created_at, updated_at)
       SELECT ${NEW_ID}, ${prefix} || ':${channel}:' || t.id, '${channel}', t.user_id, t.id, ?2, ?4, ?4, ?4
       FROM ${TARGET_TABLES[channel]} t
       WHERE t.disabled_at IS NULL AND t.user_id IN (SELECT value FROM json_each(?3)) ${gate}
       RETURNING id`,
    )
    .bind(
      input.eventKey,
      JSON.stringify(input.message),
      JSON.stringify(input.userIds),
      now,
      ...(input.state ? [input.state.key, input.state.value] : []),
    );
}

export async function enqueuePush(db: D1Database, input: EnqueueInput, now: number): Promise<{ queued: number; changed: boolean }> {
  const casState = input.state
    ? [
        db
          .prepare(
            `INSERT INTO push_state (state_key, value_text, sequence, updated_at) VALUES (?1, ?2, 1, ?3)
             ON CONFLICT (state_key) DO UPDATE SET
               value_text = excluded.value_text, sequence = push_state.sequence + 1, updated_at = excluded.updated_at
             WHERE push_state.value_text IS NOT excluded.value_text
             RETURNING sequence`,
          )
          .bind(input.state.key, input.state.value, now),
      ]
    : [];
  const results = await db.batch([...casState, ...input.channels.map((channel) => fanOut(db, channel, input, now))]);
  const queued = results.slice(casState.length).reduce((total, result) => total + result.results.length, 0);
  return { queued, changed: input.state ? results[0].results.length > 0 : true };
}

export type ReminderInput = {
  meetingId: string;
  clubId: string;
  userIds: string[];
  remindAt: number;
  message: Pick<PushMessage, "title" | "body" | "url">;
};

export async function scheduleReminders(db: D1Database, input: ReminderInput, now: number): Promise<number> {
  const { results } = await db
    .prepare(
      `INSERT INTO meeting_reminders (id, meeting_id, club_id, user_id, remind_at, title, body, url, created_at)
       SELECT ${NEW_ID}, ?1, ?2, value, ?3, ?4, ?5, ?6, ?7 FROM json_each(?8) WHERE true
       ON CONFLICT (meeting_id, user_id, remind_at) DO UPDATE SET
         club_id = excluded.club_id, title = excluded.title, body = excluded.body, url = excluded.url, canceled_at = NULL
       WHERE meeting_reminders.sent_at IS NULL
       RETURNING id`,
    )
    .bind(input.meetingId, input.clubId, input.remindAt, input.message.title, input.message.body, input.message.url, now, JSON.stringify(input.userIds))
    .all();
  return results.length;
}

function reminderDedupePrefix(meetingId: string): string {
  return `meeting:${meetingId}:`;
}

export async function cancelReminders(db: D1Database, meetingId: string, now: number): Promise<{ canceled: number; dropped: number }> {
  const prefix = reminderDedupePrefix(meetingId);
  const [canceled, dropped] = await db.batch([
    db
      .prepare(`UPDATE meeting_reminders SET canceled_at = ?2 WHERE meeting_id = ?1 AND sent_at IS NULL AND canceled_at IS NULL RETURNING id`)
      .bind(meetingId, now),
    db
      .prepare(
        `UPDATE push_outbox SET status = 'dead', last_error = 'canceled', updated_at = ?3
         WHERE dedupe_key >= ?1 AND dedupe_key < ?2 AND status = 'pending'
         RETURNING id`,
      )
      .bind(prefix, `${prefix.slice(0, -1)};`, now),
  ]);
  return { canceled: canceled.results.length, dropped: dropped.results.length };
}

export async function purgePushHistory(db: D1Database, now: number): Promise<void> {
  const history = now - HISTORY_RETENTION_MS;
  const disabled = now - DISABLED_TARGET_RETENTION_MS;
  await db.batch([
    db.prepare(`DELETE FROM push_outbox WHERE status IN ('sent', 'failed', 'dead') AND updated_at <= ?1`).bind(history),
    db.prepare(`DELETE FROM meeting_reminders WHERE sent_at <= ?1 OR canceled_at <= ?1`).bind(history),
    db.prepare(`DELETE FROM push_subscriptions WHERE disabled_at <= ?1`).bind(disabled),
    db.prepare(`DELETE FROM native_push_installations WHERE disabled_at <= ?1`).bind(disabled),
    db.prepare(`DELETE FROM push_state WHERE updated_at <= ?1`).bind(now - STATE_RETENTION_MS),
  ]);
}
