import { statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { database } from "./db.ts";
const db = database();
try {
  const [
    { rows: jobs },
    {
      rows: [size],
    },
    {
      rows: [quality],
    },
    disk,
  ] = await Promise.all([
    db.query(
      "SELECT state,count(*)::int AS count,max(extract(epoch FROM now()-updated_at)) AS oldest_seconds FROM catalog_jobs GROUP BY state",
    ),
    db.query("SELECT pg_database_size(current_database()) AS database_bytes"),
    db.query(
      "SELECT count(*)::int AS published,count(*) FILTER(WHERE payload->>'image_url' IS NOT NULL)::int AS with_cover,count(*) FILTER(WHERE payload->>'release_year' IS NOT NULL)::int AS with_release_year FROM published_games",
    ),
    statfs(tmpdir()),
  ]);
  console.log(
    JSON.stringify({
      event: "catalog_metrics",
      at: new Date().toISOString(),
      jobs,
      ...size,
      ...quality,
      scratch_free_bytes: disk.bavail * disk.bsize,
    }),
  );
  if (process.argv.includes("--check")) {
    // Development thresholds, not a promised customer SLO. Monitoring can consume the exit code.
    const alerts: string[] = [];
    if (disk.bavail * disk.bsize < 2_000_000_000)
      alerts.push("scratch_disk_low");
    if (
      jobs.some(
        (j) =>
          ["queued", "retryable_failure"].includes(j.state) &&
          Number(j.oldest_seconds) > 86400,
      )
    )
      alerts.push("queue_older_than_24h");
    if (jobs.some((j) => j.state === "manual_review" && j.count > 20))
      alerts.push("manual_review_backlog");
    console.log(JSON.stringify({ event: "catalog_alerts", alerts }));
    if (alerts.length) process.exitCode = 2;
  }
} finally {
  await db.end();
}
