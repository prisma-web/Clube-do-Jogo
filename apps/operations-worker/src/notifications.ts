import pg from "pg";
import webpush from "web-push";
import { logLostPoolConnections } from "../../../packages/catalog-core/src/lost-connections.ts";
const dsn = process.env.APP_DATABASE_URL;
if (!dsn) throw Error("APP_DATABASE_URL is required");
const keys = [
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY,
];
if (keys.some((k) => !k))
  throw Error("VAPID is not configured; no notifications were attempted");
webpush.setVapidDetails(keys[0]!, keys[1]!, keys[2]!);
const db = new pg.Pool({
  connectionString: dsn,
  max: 2,
  statement_timeout: 10000,
});
logLostPoolConnections(db, "App");
function allowed(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      ([
        "fcm.googleapis.com",
        "android.googleapis.com",
        "updates.push.services.mozilla.com",
      ].includes(u.hostname) ||
        u.hostname.endsWith(".push.apple.com") ||
        u.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}
try {
  for (let n = 0; n < 100; n++) {
    const {
      rows: [job],
    } = await db.query(
      `WITH next AS(SELECT id FROM notification_outbox WHERE (state IN ('pending','retryable_failure') AND available_at<=now() OR state='sending' AND lease_until<now()) AND attempts<8 ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE notification_outbox SET state='sending',attempts=attempts+1,lease_until=now()+interval '5 minutes' FROM next WHERE notification_outbox.id=next.id RETURNING notification_outbox.*`,
    );
    if (!job) break;
    try {
      const {
        rows: [club],
      } = await db.query(
        "SELECT slug FROM clubs WHERE id=$1 AND archived_at IS NULL",
        [job.club_id],
      );
      const {
        rows: [comment],
      } = job.payload.commentId
        ? await db.query(
            "SELECT user_id FROM club_comments WHERE id=$1 AND club_id=$2",
            [job.payload.commentId, job.club_id],
          )
        : { rows: [] };
      if (!club || (job.payload.commentId && !comment)) {
        await db.query(
          "UPDATE notification_outbox SET state='cancelled',lease_until=NULL WHERE id=$1",
          [job.id],
        );
        continue;
      }
      const { rows: subscriptions } = await db.query(
        `SELECT s.* FROM push_subscriptions s JOIN club_memberships m ON m.user_id=s.user_id AND m.club_id=$1 AND m.status='active' LEFT JOIN account_preferences p ON p.user_id=s.user_id WHERE coalesce(p.push_enabled,true) AND ($2::uuid IS NULL OR s.user_id<>$2) AND NOT EXISTS(SELECT 1 FROM user_blocks b WHERE b.user_id=s.user_id AND b.blocked_user_id=$2) AND NOT EXISTS(SELECT 1 FROM notification_deliveries d WHERE d.event_id=$3 AND d.subscription_id=s.id AND d.state='sent')`,
        [job.club_id, comment?.user_id || null, job.id],
      );
      const payload = JSON.stringify({
        title:
          job.payload.type === "premium_expiry"
            ? "O premium do clube está perto do fim"
            : comment
              ? "Nova conversa no seu clube"
              : "Novo ciclo do clube",
        body: "Abra o clube para acompanhar.",
        url:
          job.payload.type === "premium_expiry"
            ? `/c/${club.slug}/loja`
            : `/c/${club.slug}/jogo-do-mes${comment ? "?section=timeline" : ""}`,
        tag: job.event_key,
      });
      for (const sub of subscriptions) {
        if (
          !(
            await db.query(
              "SELECT 1 FROM club_memberships WHERE club_id=$1 AND user_id=$2 AND status='active'",
              [job.club_id, sub.user_id],
            )
          ).rowCount
        )
          continue;
        if (!allowed(sub.endpoint)) {
          await db.query("DELETE FROM push_subscriptions WHERE id=$1", [
            sub.id,
          ]);
          continue;
        }
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
            { TTL: 86400, timeout: 10000 },
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await db.query("DELETE FROM push_subscriptions WHERE id=$1", [
              sub.id,
            ]);
            continue;
          }
          throw error;
        }
        await db.query(
          "INSERT INTO notification_deliveries(event_id,subscription_id,state) VALUES($1,$2,'sent') ON CONFLICT(event_id,subscription_id) DO UPDATE SET state='sent',updated_at=now()",
          [job.id, sub.id],
        );
      }
      await db.query(
        "UPDATE notification_outbox SET state='sent',lease_until=NULL,last_error=NULL WHERE id=$1",
        [job.id],
      );
    } catch {
      await db.query(
        "UPDATE notification_outbox SET state='retryable_failure',lease_until=NULL,available_at=now()+make_interval(secs=>least(3600,30*power(2,attempts)::int)),last_error='delivery_failed' WHERE id=$1",
        [job.id],
      );
    }
  }
} finally {
  await db.end();
}
