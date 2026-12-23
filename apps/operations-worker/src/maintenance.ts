import pg from "pg";
import { logLostPoolConnections } from "../../../packages/catalog-core/src/lost-connections.ts";
const dsn = process.env.APP_DATABASE_URL;
if (!dsn) throw Error("APP_DATABASE_URL is required");
const db = new pg.Pool({
  connectionString: dsn,
  max: 1,
  statement_timeout: 10000,
});
logLostPoolConnections(db, "App");
try {
  const result = await db.query(`WITH expirations AS(
  SELECT club_id,max(ends_at) AS ends_at FROM club_boosts WHERE revoked_at IS NULL GROUP BY club_id
 ) INSERT INTO notification_outbox(club_id,event_key,payload)
 SELECT e.club_id,'premium-expiry:'||e.club_id||':'||e.ends_at::text,jsonb_build_object('type','premium_expiry','ends_at',e.ends_at)
 FROM expirations e JOIN clubs c ON c.id=e.club_id AND c.archived_at IS NULL
 WHERE e.ends_at>now() AND e.ends_at<=now()+interval '7 days'
 ON CONFLICT(event_key) DO NOTHING`);
  console.log(
    JSON.stringify({
      event: "expiry_reminders_queued",
      count: result.rowCount,
    }),
  );
  await db.query(
    "DELETE FROM request_limits WHERE window_start<now()-interval '1 day'",
  );
  const {
    rows: [health],
  } = await db.query(
    `SELECT count(*) FILTER(WHERE state IN ('pending','retryable_failure')) AS pending,count(*) FILTER(WHERE attempts>=8 AND state<>'sent') AS exhausted,extract(epoch FROM now()-min(available_at) FILTER(WHERE state IN ('pending','retryable_failure'))) AS oldest_seconds FROM notification_outbox`,
  );
  console.log(JSON.stringify({ event: "outbox_health", ...health }));
} finally {
  await db.end();
}
