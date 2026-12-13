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
         user_agent = excluded.user_agent, updated_at = excluded.updated_at, disabled_at = NULL,
         version = push_subscriptions.version + 1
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
    .prepare(`UPDATE push_subscriptions SET disabled_at = ?3, updated_at = ?3, version = version + 1 WHERE endpoint = ?2 AND user_id = ?1 AND disabled_at IS NULL RETURNING id`)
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

export type RegisterOutcome =
  | { kind: "linked"; linkedAt: string; rotated: boolean; transferred: boolean }
  | { kind: "token_owned_by_other" };

const RELEASED_BY_REINSTALL = `SELECT id FROM native_push_installations
  WHERE user_id = ?1 AND installation_id <> ?2 AND expo_push_token = ?3 AND disabled_at = ?4`;
const REINSTALLED = `SELECT id FROM native_push_installations
  WHERE user_id = ?1 AND installation_id = ?2 AND expo_push_token = ?3 AND disabled_at IS NULL`;
const CANCEL = "status = 'canceled', lease_until = NULL, lease_token = NULL";

function moveDeliveriesToReinstall(db: D1Database, input: InstallationInput, now: number): D1PreparedStatement[] {
  const scope = `channel = 'expo' AND user_id = ?1`;
  const onOld = `${scope} AND target_id IN (${RELEASED_BY_REINSTALL})`;
  const onNew = `${scope} AND target_id IN (${REINSTALLED})`;
  return [
    `DELETE FROM push_outbox
     WHERE ${onNew}
       AND (
         (status IN ('pending', 'leased', 'canceled', 'failed', 'dead')
           AND event_key IN (SELECT event_key FROM push_outbox WHERE ${onOld} AND status IN ('leased', 'sent')))
         OR (status IN ('canceled', 'failed', 'dead')
           AND event_key IN (SELECT event_key FROM push_outbox WHERE ${onOld} AND status = 'pending'))
       )`,
    `UPDATE push_outbox SET ${CANCEL}, updated_at = ?4
     WHERE ${onOld}
       AND (
         (status = 'pending' AND event_key IN (SELECT event_key FROM push_outbox WHERE ${onNew} AND status IN ('pending', 'leased', 'sent')))
         OR (status = 'leased' AND event_key IN (SELECT event_key FROM push_outbox WHERE ${onNew} AND status = 'sent'))
       )`,
    `UPDATE OR IGNORE push_outbox SET target_id = (${REINSTALLED})
     WHERE ${onOld} AND status IN ('pending', 'leased', 'sent') AND EXISTS (${REINSTALLED})`,
  ].map((sql) => db.prepare(sql).bind(input.userId, input.installationId, input.expoPushToken, now));
}

export async function registerInstallation(db: D1Database, input: InstallationInput, now: number): Promise<RegisterOutcome> {
  const [previous, released, saved] = await db.batch<{ expo_push_token?: string; user_id?: string }>([
    db
      .prepare(`SELECT expo_push_token FROM native_push_installations WHERE user_id = ?1 AND installation_id = ?2 AND disabled_at IS NULL`)
      .bind(input.userId, input.installationId),
    db
      .prepare(
        `UPDATE native_push_installations SET disabled_at = ?4, updated_at = ?4, version = version + 1
         WHERE expo_push_token = ?3 AND disabled_at IS NULL
           AND ((user_id = ?1 AND installation_id <> ?2) OR (user_id <> ?1 AND installation_id = ?2))
         RETURNING user_id`,
      )
      .bind(input.userId, input.installationId, input.expoPushToken, now),
    db
      .prepare(
        `INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, app_version, created_at, updated_at)
         SELECT ${NEW_ID}, ?1, ?2, ?3, ?4, ?5, ?6, ?6
         WHERE NOT EXISTS (SELECT 1 FROM native_push_installations WHERE expo_push_token = ?3 AND disabled_at IS NULL AND user_id <> ?1)
         ON CONFLICT (user_id, installation_id) DO UPDATE SET
           expo_push_token = excluded.expo_push_token, platform = excluded.platform, app_version = excluded.app_version,
           updated_at = excluded.updated_at, disabled_at = NULL, version = native_push_installations.version + 1
         RETURNING id`,
      )
      .bind(input.userId, input.installationId, input.expoPushToken, input.platform, input.appVersion, now),
    ...moveDeliveriesToReinstall(db, input, now),
  ]);
  if (!saved.results.length) return { kind: "token_owned_by_other" };
  const previousToken = previous.results[0]?.expo_push_token;
  return {
    kind: "linked",
    linkedAt: new Date(now).toISOString(),
    rotated: previousToken !== undefined && previousToken !== input.expoPushToken,
    transferred: released.results.some((row) => row.user_id !== input.userId),
  };
}

export async function unlinkInstallation(db: D1Database, userId: string, installationId: string, expoPushToken: string, now: number) {
  const row = await db
    .prepare(
      `UPDATE native_push_installations SET disabled_at = ?4, updated_at = ?4, version = version + 1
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

function fanOut(db: D1Database, channel: Channel, input: EnqueueInput, opId: string, now: number): D1PreparedStatement {
  const eventKey = input.state ? `?1 || ':' || (SELECT sequence FROM push_state WHERE state_key = ?5)` : "?1";
  const gate = input.state ? `AND EXISTS (SELECT 1 FROM push_state WHERE state_key = ?5 AND last_op_id = ?6)` : "";
  return db
    .prepare(
      `INSERT OR IGNORE INTO push_outbox (id, event_key, channel, user_id, target_id, payload_json, next_attempt_at, created_at, updated_at)
       SELECT ${NEW_ID}, ${eventKey}, '${channel}', t.user_id, t.id, ?2, ?4, ?4, ?4
       FROM ${TARGET_TABLES[channel]} t
       WHERE t.disabled_at IS NULL AND t.user_id IN (SELECT value FROM json_each(?3)) ${gate}
       RETURNING id`,
    )
    .bind(
      input.eventKey,
      JSON.stringify(input.message),
      JSON.stringify(input.userIds),
      now,
      ...(input.state ? [input.state.key, opId] : []),
    );
}

export async function enqueuePush(db: D1Database, input: EnqueueInput, now: number): Promise<{ queued: number; changed: boolean }> {
  const opId = crypto.randomUUID();
  const casState = input.state
    ? [
        db
          .prepare(
            `INSERT INTO push_state (state_key, value_text, sequence, updated_at, last_op_id) VALUES (?1, ?2, 1, ?3, ?4)
             ON CONFLICT (state_key) DO UPDATE SET
               value_text = excluded.value_text, sequence = push_state.sequence + 1, updated_at = excluded.updated_at,
               last_op_id = excluded.last_op_id
             WHERE push_state.value_text IS NOT excluded.value_text
             RETURNING sequence`,
          )
          .bind(input.state.key, input.state.value, now, opId),
      ]
    : [];
  const results = await db.batch([...casState, ...input.channels.map((channel) => fanOut(db, channel, input, opId, now))]);
  const queued = results.slice(casState.length).reduce((total, result) => total + result.results.length, 0);
  return { queued, changed: input.state ? results[0].results.length > 0 : true };
}

export const DEFAULT_REMINDER_KIND = "default";

export type ReminderInput = {
  meetingId: string;
  clubId: string;
  kind: string;
  userIds: string[];
  remindAt: number;
  message: Pick<PushMessage, "title" | "body" | "url">;
};

const SUPERSEDED_REMINDERS = `meeting_id = ?1 AND kind = ?2 AND remind_at <> ?3 AND user_id IN (SELECT value FROM json_each(?4))
  AND NOT EXISTS (
    SELECT 1 FROM meeting_reminders sent
    WHERE sent.meeting_id = ?1 AND sent.kind = ?2 AND sent.remind_at = ?3 AND sent.user_id = meeting_reminders.user_id AND sent.sent_at IS NOT NULL
  )`;

const CANCEL_REMINDER_DELIVERIES = `UPDATE push_outbox SET ${CANCEL}, updated_at = ?5
  WHERE status IN ('pending', 'leased') AND reminder_id IN`;

export async function scheduleReminders(db: D1Database, input: ReminderInput, now: number): Promise<number> {
  const scope = [input.meetingId, input.kind, input.remindAt, JSON.stringify(input.userIds), now] as const;
  const [, , saved] = await db.batch([
    db.prepare(`${CANCEL_REMINDER_DELIVERIES} (SELECT id FROM meeting_reminders WHERE ${SUPERSEDED_REMINDERS})`).bind(...scope),
    db
      .prepare(`UPDATE meeting_reminders SET canceled_at = ?5 WHERE ${SUPERSEDED_REMINDERS} AND sent_at IS NULL AND canceled_at IS NULL`)
      .bind(...scope),
    db
      .prepare(
        `INSERT INTO meeting_reminders (id, meeting_id, kind, remind_at, user_id, created_at, club_id, title, body, url)
         SELECT ${NEW_ID}, ?1, ?2, ?3, value, ?5, ?6, ?7, ?8, ?9 FROM json_each(?4) WHERE true
         ON CONFLICT (meeting_id, user_id, kind, remind_at) DO UPDATE SET
           club_id = excluded.club_id, title = excluded.title, body = excluded.body, url = excluded.url, canceled_at = NULL
         WHERE meeting_reminders.sent_at IS NULL
         RETURNING id`,
      )
      .bind(...scope, input.clubId, input.message.title, input.message.body, input.message.url),
  ]);
  return saved.results.length;
}

export type ReminderFilter = { meetingId: string; clubId?: string; userId?: string; kind?: string };

const FILTERED_REMINDERS = `meeting_id = ?1 AND (?2 IS NULL OR club_id = ?2) AND (?3 IS NULL OR user_id = ?3) AND (?4 IS NULL OR kind = ?4)`;

export async function cancelReminders(db: D1Database, filter: ReminderFilter, now: number): Promise<{ canceled: number; dropped: number }> {
  const scope = [filter.meetingId, filter.clubId ?? null, filter.userId ?? null, filter.kind ?? null, now] as const;
  const [dropped, canceled] = await db.batch([
    db.prepare(`${CANCEL_REMINDER_DELIVERIES} (SELECT id FROM meeting_reminders WHERE ${FILTERED_REMINDERS}) RETURNING id`).bind(...scope),
    db
      .prepare(`UPDATE meeting_reminders SET canceled_at = ?5 WHERE ${FILTERED_REMINDERS} AND sent_at IS NULL AND canceled_at IS NULL RETURNING id`)
      .bind(...scope),
  ]);
  return { canceled: canceled.results.length, dropped: dropped.results.length };
}

export async function purgePushHistory(db: D1Database, now: number): Promise<void> {
  const history = now - HISTORY_RETENTION_MS;
  const disabled = now - DISABLED_TARGET_RETENTION_MS;
  await db.batch([
    db.prepare(`DELETE FROM push_outbox WHERE status IN ('sent', 'failed', 'dead', 'canceled') AND updated_at <= ?1`).bind(history),
    db.prepare(`DELETE FROM meeting_reminders WHERE sent_at <= ?1 OR canceled_at <= ?1`).bind(history),
    db.prepare(`DELETE FROM push_subscriptions WHERE disabled_at <= ?1`).bind(disabled),
    db.prepare(`DELETE FROM native_push_installations WHERE disabled_at <= ?1`).bind(disabled),
    db.prepare(`DELETE FROM push_state WHERE updated_at <= ?1`).bind(now - STATE_RETENTION_MS),
  ]);
}

export function stopUserPush(db: D1Database, userId: string, now: number): D1PreparedStatement[] {
  return [
    db
      .prepare(`UPDATE push_subscriptions SET disabled_at = ?2, updated_at = ?2, version = version + 1 WHERE user_id = ?1 AND disabled_at IS NULL`)
      .bind(userId, now),
    db
      .prepare(`UPDATE native_push_installations SET disabled_at = ?2, updated_at = ?2, version = version + 1 WHERE user_id = ?1 AND disabled_at IS NULL`)
      .bind(userId, now),
    db.prepare(`UPDATE push_outbox SET ${CANCEL}, updated_at = ?2 WHERE user_id = ?1 AND status IN ('pending', 'leased')`).bind(userId, now),
    db.prepare(`UPDATE meeting_reminders SET canceled_at = ?2 WHERE user_id = ?1 AND sent_at IS NULL AND canceled_at IS NULL`).bind(userId, now),
  ];
}
