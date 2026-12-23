import pg from "pg";
import { logLostConnection } from "../../../packages/catalog-core/src/lost-connections.ts";
if (!process.env.APP_DATABASE_URL) throw Error("APP_DATABASE_URL is required");
const db = new pg.Client({
  connectionString: process.env.APP_DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
logLostConnection(db, "App");
await db.connect();
try {
  const reviews = await db.query(
    "SELECT count(*)::int AS pending FROM billing_manual_reviews WHERE status='pending'",
  );
  console.log(
    JSON.stringify({
      event: "billing_manual_reviews",
      pending: reviews.rows[0].pending,
    }),
  );
  if (process.argv.includes("--check") && reviews.rows[0].pending > 0)
    process.exitCode = 2;
  const sharded = await db.query(
    "SELECT to_regclass('public.product_daily_metric_shards') IS NOT NULL AS ready",
  );
  const shards = sharded.rows[0].ready
    ? " UNION ALL SELECT day,event,count FROM product_daily_metric_shards"
    : "";
  const { rows } = await db.query(
    `SELECT day,event,sum(count)::bigint AS count FROM (SELECT day,event,count FROM product_daily_metrics${shards}) metric WHERE day>=current_date-30 GROUP BY day,event ORDER BY day,event`,
  );
  console.log(
    JSON.stringify({
      event: "product_aggregate_metrics",
      days: 30,
      metrics: rows,
      semantics: "event counts, not unique users or cohort conversion",
    }),
  );
} finally {
  await db.end();
}
