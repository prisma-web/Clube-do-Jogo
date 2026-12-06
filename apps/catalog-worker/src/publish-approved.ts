import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { database } from "./db.ts";
const db = database("publisher");
try {
  const { rows } = await db.query(
    `SELECT c.id FROM catalog_jobs j CROSS JOIN LATERAL(SELECT id,review,human_decision FROM catalog_candidates WHERE job_id=j.id ORDER BY created_at DESC LIMIT 1)c WHERE j.state='manual_review' AND c.review->>'approved'='true' AND c.human_decision='approved' AND NOT EXISTS(SELECT 1 FROM worker_controls WHERE worker='publisher' AND paused)`,
  );
  let published = 0;
  let held = 0;
  for (const row of rows) {
    const result = spawnSync(
      process.execPath,
      [
        "--experimental-strip-types",
        fileURLToPath(new URL("./publish.ts", import.meta.url)),
        row.id,
      ],
      { encoding: "utf8", timeout: 30000 },
    );
    if (result.status === 0) {
      published++;
      process.stdout.write(result.stdout);
    } else {
      held++;
      console.log(
        JSON.stringify({
          event: "publication_held",
          candidate: row.id,
          reason:
            result.stderr.match(/Error: ([^\n]+)/)?.[1] || "publication_failed",
        }),
      );
    }
  }
  console.log(JSON.stringify({ published, held }));
} finally {
  await db.end();
}
