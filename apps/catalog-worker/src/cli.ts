import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./db.ts";
import { enrichmentPilotTitles, pilot } from "./pilot.ts";
import { CodexExecutor } from "./executor.ts";
import { validateCandidate } from "../../../packages/catalog-core/src/index.ts";
import type { CatalogCandidate } from "../../../packages/catalog-contracts/src/index.ts";
import {
  researchPrompt,
  researchPromptVersion,
  reviewPrompt,
  reviewPromptVersion,
} from "./prompts.ts";
import { researchOutputSchema, reviewOutputSchema } from "./schemas.ts";
import type { Pool } from "pg";
import { discoverCatalogSources } from "../../../packages/catalog-sources/src/index.ts";

const cohortId = process.env.CATALOG_COHORT || "enrichment-v1";
async function seedEnrichmentCohort(db: Pool) {
  await db.query(
    "INSERT INTO catalog_cohorts(id,label,description,active) VALUES($1,$2,$3,true) ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,description=EXCLUDED.description,active=true",
    [
      cohortId,
      "Piloto rico — 10 jogos",
      "Valida schema v4, proveniência, mídia independente e revisão humana antes dos outros 90.",
    ],
  );
  for (const [index, title] of enrichmentPilotTitles.entries()) {
    await db.query(
      "INSERT INTO catalog_cohort_games(cohort_id,game_id,position) SELECT $1,id,$3 FROM catalog_index WHERE title=$2 ON CONFLICT(cohort_id,game_id) DO UPDATE SET position=EXCLUDED.position,enabled=true",
      [cohortId, title, index + 1],
    );
  }
}
async function runAgent<T>(
  db: Pool,
  executor: CodexExecutor,
  jobId: string,
  phase: "research" | "adversarial_review",
  promptVersion: string,
  prompt: string,
  schema: object,
) {
  const promptHash = createHash("sha256").update(prompt).digest("hex");
  const {
    rows: [run],
  } = await db.query(
    "INSERT INTO agent_runs(job_id,phase,model,reasoning_effort,prompt_version,prompt_sha256,cli_version,status) VALUES($1,$2,$3,$4,$5,$6,$7,'running') RETURNING id",
    [
      jobId,
      phase,
      executor.config.model,
      executor.config.reasoningEffort,
      promptVersion,
      promptHash,
      executor.config.cliVersion,
    ],
  );
  try {
    const result = await executor.run<T>(prompt, schema, shutdown.signal);
    await db.query(
      "UPDATE agent_runs SET status='succeeded',duration_ms=$2,input_tokens=$3,cached_input_tokens=$4,output_tokens=$5,completed_at=now() WHERE id=$1",
      [
        run.id,
        result.telemetry.durationMs,
        result.telemetry.inputTokens,
        result.telemetry.cachedInputTokens,
        result.telemetry.outputTokens,
      ],
    );
    return { ...result, runId: run.id as string };
  } catch (error) {
    await db.query(
      "UPDATE agent_runs SET status=$2,error=$3,completed_at=now() WHERE id=$1",
      [
        run.id,
        shutdown.signal.aborted ? "cancelled" : "failed",
        error instanceof Error ? error.message : "unknown",
      ],
    );
    throw error;
  }
}
const command = process.argv[2] || "status";
const db = database(["run", "recheck"].includes(command));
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
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/007_rich_catalog.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/008_studio_permissions.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/009_player_mode.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      await readFile(
        new URL(
          "../../../infra/catalog-db/010_media_previews_and_sources.sql",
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
    await seedEnrichmentCohort(db);
    console.log(
      JSON.stringify({ event: "pilot_indexed", count: pilot.length }),
    );
  } else if (command === "pilot") {
    await seedEnrichmentCohort(db);
    const { rows } = await db.query(
      `UPDATE catalog_jobs j SET state='queued',attempts=0,available_at=now(),last_error=NULL,lease_owner=NULL,lease_until=NULL,updated_at=now()
       FROM catalog_cohort_games cg WHERE cg.cohort_id=$1 AND cg.enabled AND cg.game_id=j.game_id
       AND (j.lease_until IS NULL OR j.lease_until<now()) RETURNING j.game_id`,
      [cohortId],
    );
    await db.query(
      "INSERT INTO catalog_events(kind,actor,payload) VALUES('pilot_prepared','catalog_cli',$1)",
      [JSON.stringify({ cohortId, count: rows.length })],
    );
    console.log(
      JSON.stringify({ event: "pilot_prepared", cohortId, count: rows.length }),
    );
  } else if (command === "repair") {
    await db.query(
      "UPDATE catalog_jobs SET state='queued',attempts=0,available_at=now(),lease_owner=null,lease_until=null WHERE state IN ('manual_review','retryable_failure') OR (state IN ('researching','reviewing') AND lease_until<now())",
    );
  } else if (command === "run") {
    // Every pool connection uses least privilege, even with the local admin DSN.
    // Production must additionally use a dedicated non-superuser login.
    const executor = new CodexExecutor();
    const allowFullCatalog = process.env.CATALOG_ALLOW_FULL_CATALOG === "true";
    const { rows: sourceRows } = await db.query(
      "SELECT host FROM source_policies WHERE enabled AND access_mode<>'blocked' ORDER BY host",
    );
    const allowedHosts = sourceRows.map((row) => row.host as string);
    const limit = Math.max(1, Math.min(100, Number(process.argv[3]) || 1));
    for (let n = 0; n < limit && !shutdown.signal.aborted; n++) {
      const paused = await db.query(
        "SELECT paused FROM worker_controls WHERE worker='research'",
      );
      if (paused.rows[0]?.paused) break;
      const owner = randomUUID();
      const {
        rows: [job],
      } = await db.query(
        `WITH next AS (
    SELECT j.id FROM catalog_jobs j JOIN catalog_index i ON i.id=j.game_id
    WHERE ($2::boolean OR EXISTS(SELECT 1 FROM catalog_cohort_games cg JOIN catalog_cohorts cc ON cc.id=cg.cohort_id WHERE cg.game_id=j.game_id AND cg.cohort_id=$3 AND cg.enabled AND cc.active)) AND
      ((j.state IN ('queued','retryable_failure') AND j.available_at<=now()) OR
      (j.state IN ('researching','candidate_ready','reviewing') AND j.lease_until<now())) AND j.attempts<5
    ORDER BY CASE WHEN NOT $2::boolean THEN (SELECT cg.position FROM catalog_cohort_games cg WHERE cg.game_id=j.game_id AND cg.cohort_id=$3) ELSE 0 END,
      i.priority + ln(1+i.demand)*20 + greatest(0,least(100,i.popularity))/5 DESC,j.available_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1)
    UPDATE catalog_jobs SET state='researching', attempts=attempts+1, lease_owner=$1,
      lease_until=now()+interval '15 minutes' FROM next WHERE catalog_jobs.id=next.id RETURNING catalog_jobs.*`,
        [owner, allowFullCatalog, cohortId],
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
        } = await db.query(
          "SELECT id,title,1 AS revision FROM catalog_index WHERE id=$1",
          [job.game_id],
        );
        const previousIssues =
          (
            await db.query(
              "SELECT review FROM catalog_candidates WHERE job_id=$1 ORDER BY created_at DESC LIMIT 1",
              [job.id],
            )
          ).rows[0]?.review?.issues || [];
        const discovery = await discoverCatalogSources(
          identity.title,
          allowedHosts,
        );
        for (const source of discovery)
          await db.query(
            "INSERT INTO source_fetches(game_id,host,url,status,http_status,error,completed_at) VALUES($1,$2,$3,$4,$5,$6,now())",
            [
              job.game_id,
              source.host,
              source.url,
              source.status,
              source.httpStatus,
              source.error,
            ],
          );
        const research = await runAgent<CatalogCandidate>(
          db,
          executor,
          job.id,
          "research",
          researchPromptVersion,
          researchPrompt(identity, previousIssues, allowedHosts, discovery),
          researchOutputSchema,
        );
        const candidate = research.output;
        // These values describe OUR collection execution, not facts a model may invent.
        candidate.model = executor.config.model;
        candidate.promptVersion = researchPromptVersion;
        candidate.executor = executor.config;
        candidate.game.revision = Number(identity.revision);
        if (Array.isArray(candidate.evidence))
          candidate.evidence = candidate.evidence
            .filter((e) => !["id", "revision"].includes(e.field))
            .map((e) => ({ ...e, collectedAt: new Date().toISOString() }));
        if (candidate.game.id !== job.game_id)
          throw new Error("identity_mismatch");
        const errors = validateCandidate(candidate, allowedHosts);
        const {
          rows: [saved],
        } = await db.query(
          "INSERT INTO catalog_candidates(job_id,payload) SELECT id,$2::jsonb FROM catalog_jobs WHERE id=$1 AND lease_owner=$3 AND lease_until>now() RETURNING id",
          [job.id, JSON.stringify(candidate), owner],
        );
        if (!saved) throw new Error("lease_lost");
        await db.query("UPDATE agent_runs SET candidate_id=$2 WHERE id=$1", [
          research.runId,
          saved.id,
        ]);
        await db.query(
          "INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('candidate_created',$1,'catalog_worker',$2)",
          [
            job.game_id,
            JSON.stringify({
              candidateId: saved.id,
              promptVersion: researchPromptVersion,
            }),
          ],
        );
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
          : (
              await runAgent<{
                approved: boolean;
                issues: string[];
                checkedUrls: string[];
              }>(
                db,
                executor,
                job.id,
                "adversarial_review",
                reviewPromptVersion,
                reviewPrompt(candidate, allowedHosts),
                reviewOutputSchema,
              )
            ).output;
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
        await db.query(
          "INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('candidate_reviewed',$1,'catalog_worker',$2)",
          [
            job.game_id,
            JSON.stringify({
              approved: review.approved,
              issues: review.issues,
            }),
          ],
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
        await db.query(
          "INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('job_failed',$1,'catalog_worker',$2)",
          [job.game_id, JSON.stringify({ error: message })],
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
  } else if (command === "recheck") {
    const gameId = process.argv[3];
    if (!gameId) throw new Error("recheck requires a game UUID");
    const executor = new CodexExecutor();
    const allowedHosts = (
      await db.query(
        "SELECT host FROM source_policies WHERE enabled AND access_mode<>'blocked' ORDER BY host",
      )
    ).rows.map((row) => row.host as string);
    const owner = randomUUID();
    const {
      rows: [job],
    } = await db.query(
      "UPDATE catalog_jobs SET state='reviewing',lease_owner=$2,lease_until=now()+interval '15 minutes',updated_at=now() WHERE game_id=$1 AND state='manual_review' AND (lease_until IS NULL OR lease_until<now()) RETURNING *",
      [gameId, owner],
    );
    if (!job)
      throw new Error("Game is not awaiting review or has an active lease");
    try {
      const {
        rows: [latest],
      } = await db.query(
        "SELECT payload FROM catalog_candidates WHERE job_id=$1 ORDER BY created_at DESC LIMIT 1",
        [job.id],
      );
      if (!latest) throw new Error("No candidate to recheck");
      const candidate = structuredClone(latest.payload) as CatalogCandidate;
      // Candidate revision is a valid placeholder. Only the isolated publisher
      // can read the current published revision and assign the final next value.
      candidate.game.revision = 1;
      candidate.model = executor.config.model;
      candidate.promptVersion = researchPromptVersion;
      candidate.executor = executor.config;
      const errors = validateCandidate(candidate, allowedHosts);
      if (errors.length)
        throw new Error(`candidate_invalid:${errors.join(",")}`);
      const {
        rows: [saved],
      } = await db.query(
        "INSERT INTO catalog_candidates(job_id,payload) VALUES($1,$2) RETURNING id",
        [job.id, JSON.stringify(candidate)],
      );
      const review = await runAgent<{
        approved: boolean;
        issues: string[];
        checkedUrls: string[];
      }>(
        db,
        executor,
        job.id,
        "adversarial_review",
        reviewPromptVersion,
        reviewPrompt(candidate, allowedHosts),
        reviewOutputSchema,
      );
      await db.query("UPDATE catalog_candidates SET review=$2 WHERE id=$1", [
        saved.id,
        JSON.stringify(review.output),
      ]);
      await db.query("UPDATE agent_runs SET candidate_id=$2 WHERE id=$1", [
        review.runId,
        saved.id,
      ]);
      await db.query(
        "UPDATE catalog_jobs SET state='manual_review',last_error=NULL,lease_owner=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_owner=$2",
        [job.id, owner],
      );
      console.log(
        JSON.stringify({
          event: "candidate_rechecked",
          game: gameId,
          approved: review.output.approved,
          issues: review.output.issues,
        }),
      );
    } catch (error) {
      await db.query(
        "UPDATE catalog_jobs SET state='manual_review',last_error=$3,lease_owner=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_owner=$2",
        [job.id, owner, error instanceof Error ? error.message : "unknown"],
      );
      throw error;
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
    throw new Error(
      "Commands: migrate, seed, pilot, run [maxJobs], recheck <gameId>, status, export",
    );
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  await db.end();
}
