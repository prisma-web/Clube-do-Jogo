import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./db.ts";
import { pilot } from "./pilot.ts";
import { CodexExecutor } from "./executor.ts";
import { validateCandidate } from "../../../packages/catalog-core/src/index.ts";
import { approvedHosts } from "../../../packages/catalog-sources/src/index.ts";
import type { CatalogCandidate } from "../../../packages/catalog-contracts/src/index.ts";
import { researchPrompt, reviewPrompt } from "./prompts.ts";
const command = process.argv[2] || "status";
const db = database(command === "run");
const shutdown = new AbortController();
const stop = () => shutdown.abort();
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
try {
  if (command === "migrate") {
    const url = new URL(process.env.CATALOG_DATABASE_URL!);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      throw new Error(
        "Local migrations only; review remote history separately",
      );
    await db.query(
      await readFile(
        new URL("../../../infra/catalog-db/001_catalog.sql", import.meta.url),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/002_permissions.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/003_media_rights.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/004_external_search.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/005_app_permissions.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/006_publisher_permissions.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
  } else if (command === "seed") {
    if (pilot.length !== 100)
      throw new Error(`Expected 100 games, received ${pilot.length}`);
    for (const game of pilot)
      await db.query(
        "INSERT INTO catalog_index(id,title,priority) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING",
        [game.id, game.title, game.priority],
      );
    await db.query(
      "INSERT INTO catalog_jobs(game_id) SELECT id FROM catalog_index ON CONFLICT(game_id) DO NOTHING",
    );
    console.log(
      JSON.stringify({ event: "pilot_indexed", count: pilot.length }),
    );
  } else if (command === "repair") {
    await db.query(
      "UPDATE catalog_jobs SET state='queued',attempts=0,available_at=now(),lease_owner=null,lease_until=null WHERE state IN ('manual_review','retryable_failure') OR (state IN ('researching','reviewing') AND lease_until<now())",
    );
  } else if (command === "run") {
    // Every pool connection uses least privilege, even with the local admin DSN.
    // Production must additionally use a dedicated non-superuser login.
    const executor = new CodexExecutor();
    const limit = Math.max(1, Math.min(100, Number(process.argv[3]) || 1));
    for (let n = 0; n < limit && !shutdown.signal.aborted; n++) {
      const owner = randomUUID();
      const {
        rows: [job],
      } = await db.query(
        `WITH next AS (
    SELECT j.id FROM catalog_jobs j JOIN catalog_index i ON i.id=j.game_id
    WHERE ((j.state IN ('queued','retryable_failure') AND j.available_at<=now()) OR
      (j.state IN ('researching','candidate_ready','reviewing') AND j.lease_until<now())) AND j.attempts<5
    ORDER BY i.priority + ln(1+i.demand)*20 + greatest(0,least(100,i.popularity))/5 DESC,j.available_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1)
    UPDATE catalog_jobs SET state='researching', attempts=attempts+1, lease_owner=$1,
      lease_until=now()+interval '15 minutes' FROM next WHERE catalog_jobs.id=next.id RETURNING catalog_jobs.*`,
        [owner],
      );
      if (!job) break;
      const heartbeat = setInterval(() => {
        void db
          .query(
            "UPDATE catalog_jobs SET lease_until=now()+interval '15 minutes' WHERE id=$1 AND lease_owner=$2",
            [job.id, owner],
          )
          .catch(() => {});
      }, 60000);
      try {
        const {
          rows: [identity],
        } = await db.query("SELECT id,title FROM catalog_index WHERE id=$1", [
          job.game_id,
        ]);
        const candidate = (await executor.run(
          researchPrompt(
            identity,
            (
              await db.query(
                "SELECT review FROM catalog_candidates WHERE job_id=$1 ORDER BY created_at DESC LIMIT 1",
                [job.id],
              )
            ).rows[0]?.review?.issues || [],
          ),
          shutdown.signal,
        )) as CatalogCandidate;
        // These values describe OUR collection execution, not facts a model may invent.
        candidate.model =
          process.env.CATALOG_MODEL || "codex-configured-default";
        candidate.promptVersion = "v3";
        if (Array.isArray(candidate.evidence))
          candidate.evidence = candidate.evidence
            .filter((e) => !["id", "revision"].includes(e.field))
            .map((e) => ({ ...e, collectedAt: new Date().toISOString() }));
        if (candidate.game.id !== job.game_id)
          throw new Error("identity_mismatch");
        const errors = validateCandidate(candidate, approvedHosts);
        const {
          rows: [saved],
        } = await db.query(
          "INSERT INTO catalog_candidates(job_id,payload) SELECT id,$2::jsonb FROM catalog_jobs WHERE id=$1 AND lease_owner=$3 AND lease_until>now() RETURNING id",
          [job.id, JSON.stringify(candidate), owner],
        );
        if (!saved) throw new Error("lease_lost");
        await db.query(
          "UPDATE catalog_jobs SET state='candidate_ready' WHERE id=$1 AND lease_owner=$2",
          [job.id, owner],
        );
        await db.query(
          "UPDATE catalog_jobs SET state='reviewing' WHERE id=$1 AND lease_owner=$2",
          [job.id, owner],
        );
        const review = errors.length
          ? { approved: false, issues: errors }
          : ((await executor.run(reviewPrompt(candidate), shutdown.signal)) as {
              approved: boolean;
              issues: string[];
              checkedUrls?: string[];
            });
        const reviewed = await db.query(
          "UPDATE catalog_candidates c SET review=$2 FROM catalog_jobs j WHERE c.id=$1 AND j.id=c.job_id AND j.lease_owner=$3 AND j.lease_until>now()",
          [saved.id, JSON.stringify(review), owner],
        );
        if (!reviewed.rowCount) throw new Error("lease_lost");
        // Publication is a separate command/credential; the research process never writes published_games.
        await db.query(
          "UPDATE catalog_jobs SET state='manual_review',lease_owner=null,lease_until=null,updated_at=now() WHERE id=$1 AND lease_owner=$2",
          [job.id, owner],
        );
        console.log(
          JSON.stringify({
            event: "candidate_reviewed",
            game: job.game_id,
            approved: review.approved,
            errors,
          }),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "unknown";
        await db.query(
          "UPDATE catalog_jobs SET state='retryable_failure',last_error=$3,available_at=now()+CASE WHEN $4 THEN interval '0 minutes' ELSE interval '30 minutes' END,lease_owner=null,lease_until=null WHERE id=$1 AND lease_owner=$2",
          [job.id, owner, message, shutdown.signal.aborted],
        );
        console.error(
          JSON.stringify({
            event: "job_failed",
            game: job.game_id,
            error: message,
          }),
        );
        if (message === "capacity_exhausted") process.exitCode = 75;
        if (message === "capacity_exhausted" || shutdown.signal.aborted) break;
      } finally {
        clearInterval(heartbeat);
      }
    }
  } else if (command === "status")
    console.log(
      JSON.stringify(
        (
          await db.query(
            "SELECT state,count(*) FROM catalog_jobs GROUP BY state",
          )
        ).rows,
      ),
    );
  else if (command === "export") {
    const { rows } = await db.query(
      "SELECT payload FROM published_games ORDER BY id",
    );
    for (const row of rows)
      process.stdout.write(JSON.stringify(row.payload) + "\n");
  } else
    throw new Error("Commands: migrate, seed, run [maxJobs], status, export");
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  await db.end();
}
