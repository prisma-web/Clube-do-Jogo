import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { page, css, js } from "./ui.ts";
import { reviewJs } from "./review-ui.ts";
import { researchPromptVersion } from "../../catalog-worker/src/prompts.ts";

type Role = "viewer" | "curator" | "reviewer" | "publisher" | "operator";
const levels: Record<Role, number> = {
  viewer: 0,
  curator: 1,
  reviewer: 2,
  publisher: 3,
  operator: 4,
};
const local = process.env.CATALOG_STUDIO_LOCAL === "true";
const tokenConfig: Record<string, Role> = process.env.CATALOG_STUDIO_TOKENS
  ? JSON.parse(process.env.CATALOG_STUDIO_TOKENS)
  : local
    ? { "local-catalog-operator": "operator" }
    : {};
if (!Object.keys(tokenConfig).length)
  throw new Error(
    "CATALOG_STUDIO_TOKENS is required outside local development",
  );
const connectionString = process.env.CATALOG_DATABASE_URL;
if (!connectionString) throw new Error("CATALOG_DATABASE_URL is required");
const pool = new pg.Pool({
  connectionString,
  max: 5,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
  options: "-c role=catalog_studio",
});
const host = process.env.CATALOG_STUDIO_HOST || "127.0.0.1";
if (!local && !["127.0.0.1", "::1"].includes(host))
  throw new Error(
    "Expose Catalog Studio only behind an authenticated reverse proxy",
  );
const port = Number(process.env.CATALOG_STUDIO_PORT || 43124);
const cohort = process.env.CATALOG_COHORT || "enrichment-v1";
const codexCliVersion =
  spawnSync("codex", ["--version"], {
    encoding: "utf8",
    env: Object.fromEntries(
      ["PATH", "HOME", "CODEX_HOME", "LANG", "TMPDIR"].flatMap((key) =>
        process.env[key] ? [[key, process.env[key]!]] : [],
      ),
    ),
  }).stdout.trim() || "unknown";

function json(res: ServerResponse, status: number, body: unknown) {
  const value = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(value),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(value);
}
function text(res: ServerResponse, status: number, body: string, type: string) {
  res.writeHead(status, {
    "content-type": `${type}; charset=utf-8`,
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-src https://www.youtube.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  res.end(body);
}
function roleFor(req: IncomingMessage): Role | null {
  const raw = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!raw) return null;
  for (const [token, role] of Object.entries(tokenConfig)) {
    const a = Buffer.from(raw),
      b = Buffer.from(token);
    if (a.length === b.length && timingSafeEqual(a, b)) return role;
  }
  return null;
}
function requireRole(req: IncomingMessage, res: ServerResponse, minimum: Role) {
  const role = roleFor(req);
  if (!role) {
    json(res, 401, { error: "Token inválido" });
    return null;
  }
  if (levels[role] < levels[minimum]) {
    json(res, 403, { error: "Permissão insuficiente" });
    return null;
  }
  return role;
}
async function body(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error("Corpo excede 1 MB");
    chunks.push(chunk);
  }
  return chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString("utf8"))
    : {};
}
function sameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const expected =
    process.env.CATALOG_STUDIO_ORIGIN || `http://${req.headers.host}`;
  return origin === expected;
}
function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  const role = requireRole(
    req,
    res,
    req.method === "GET" ? "viewer" : "curator",
  );
  if (!role) return;
  if (req.method !== "GET" && !sameOrigin(req)) {
    json(res, 403, { error: "Origem inválida" });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/overview") {
    const [total, states, pilot, coverage, reviews, metrics] =
      await Promise.all([
        pool.query("SELECT count(*)::int count FROM catalog_index"),
        pool.query(
          "SELECT state,count(*)::int count FROM catalog_jobs GROUP BY state ORDER BY state",
        ),
        pool.query(
          "SELECT count(*)::int total FROM catalog_cohort_games WHERE cohort_id=$1 AND enabled",
          [cohort],
        ),
        pool.query(
          `SELECT count(*) FILTER(WHERE er.game_id IS NOT NULL)::int enriched,count(*) FILTER(WHERE cover)::int cover,count(*) FILTER(WHERE gallery>=5)::int gallery,count(*) FILTER(WHERE video)::int video,count(*) FILTER(WHERE duration)::int duration,count(*) FILTER(WHERE er.game_id IS NOT NULL AND cover AND gallery>=5 AND (video OR gallery>0) AND duration)::int complete FROM catalog_cohort_games cg LEFT JOIN catalog_editorial_records er ON er.game_id=cg.game_id CROSS JOIN LATERAL(SELECT EXISTS(SELECT 1 FROM media_assets m WHERE m.game_id=cg.game_id AND m.role='cover' AND m.state IN('approved','published') AND m.rights_status='allowed') cover,(SELECT count(*) FROM media_assets m WHERE m.game_id=cg.game_id AND m.role='gameplay' AND m.state IN('approved','published') AND m.rights_status='allowed') gallery,EXISTS(SELECT 1 FROM video_embeds v WHERE v.game_id=cg.game_id AND v.embeddable AND v.state IN('approved','published')) video,EXISTS(SELECT 1 FROM duration_estimates d WHERE d.game_id=cg.game_id) duration)x WHERE cg.cohort_id=$1 AND cg.enabled`,
          [cohort],
        ),
        pool.query(
          "SELECT count(*)::int count FROM catalog_candidates c JOIN catalog_jobs j ON j.id=c.job_id WHERE j.state='manual_review' AND c.human_decision IS NULL AND NOT EXISTS(SELECT 1 FROM catalog_candidates n WHERE n.job_id=c.job_id AND n.created_at>c.created_at)",
        ),
        pool.query("SELECT * FROM catalog_daily_metrics"),
      ]);
    json(res, 200, {
      total: total.rows[0].count,
      states: states.rows,
      pilot: pilot.rows[0],
      coverage: coverage.rows[0],
      reviewCount: reviews.rows[0].count,
      metrics: metrics.rows,
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/catalog") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
    const games = await pool.query(
      `SELECT i.id,i.title,i.priority,i.popularity,i.demand,j.state,j.updated_at,(SELECT count(*) FROM media_assets m WHERE m.game_id=i.id)::int media_count,(SELECT count(*) FROM duration_estimates d WHERE d.game_id=i.id)::int duration_count FROM catalog_index i JOIN catalog_jobs j ON j.game_id=i.id WHERE $1='' OR i.title ILIKE '%'||$1||'%' OR $1=ANY(i.aliases) ORDER BY i.priority DESC,i.title LIMIT 200`,
      [q],
    );
    json(res, 200, { query: q, games: games.rows });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/queue") {
    const [jobs, reviews, controls] = await Promise.all([
      pool.query(
        "SELECT j.game_id,i.title,j.state,j.attempts,j.last_error,j.updated_at FROM catalog_jobs j JOIN catalog_index i ON i.id=j.game_id WHERE j.state<>'published' ORDER BY CASE j.state WHEN 'manual_review' THEN 0 WHEN 'retryable_failure' THEN 1 WHEN 'queued' THEN 2 ELSE 3 END,j.updated_at DESC LIMIT 200",
      ),
      pool.query(
        `SELECT c.id,j.game_id,i.title,c.payload->>'model' model,c.payload->>'promptVersion' prompt_version,jsonb_array_length(COALESCE(c.review->'issues','[]'::jsonb)) issue_count FROM catalog_candidates c JOIN catalog_jobs j ON j.id=c.job_id JOIN catalog_index i ON i.id=j.game_id WHERE j.state='manual_review' AND c.human_decision IS NULL AND NOT EXISTS(SELECT 1 FROM catalog_candidates n WHERE n.job_id=c.job_id AND n.created_at>c.created_at) ORDER BY c.created_at`,
      ),
      pool.query("SELECT * FROM worker_controls ORDER BY worker"),
    ]);
    json(res, 200, {
      jobs: jobs.rows,
      reviews: reviews.rows,
      controls: controls.rows,
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/agent") {
    const [runs, sources, fetches] = await Promise.all([
      pool.query(
        "SELECT r.*,i.title FROM agent_runs r LEFT JOIN catalog_jobs j ON j.id=r.job_id LEFT JOIN catalog_index i ON i.id=j.game_id ORDER BY r.started_at DESC LIMIT 100",
      ),
      pool.query("SELECT * FROM source_policies ORDER BY enabled DESC,label"),
      pool.query(
        "SELECT sf.*,i.title FROM source_fetches sf LEFT JOIN catalog_index i ON i.id=sf.game_id ORDER BY sf.started_at DESC LIMIT 100",
      ),
    ]);
    json(res, 200, {
      config: {
        provider: "codex_cli",
        model: process.env.CATALOG_MODEL || "gpt-5.6-sol",
        reasoningEffort: process.env.CATALOG_REASONING_EFFORT || "high",
        promptVersion: researchPromptVersion,
        cliVersion: codexCliVersion,
        cohort,
      },
      runs: runs.rows,
      sources: sources.rows,
      fetches: fetches.rows,
    });
    return;
  }
  const gameMatch = url.pathname.match(/^\/api\/games\/([0-9a-f-]+)$/i);
  if (req.method === "GET" && gameMatch && isUuid(gameMatch[1])) {
    const id = gameMatch[1];
    const [
      game,
      published,
      editorial,
      candidate,
      releases,
      assertions,
      media,
      videos,
      durations,
      runs,
    ] = await Promise.all([
      pool.query(
        "SELECT i.*,j.state,j.attempts,j.last_error,j.updated_at FROM catalog_index i JOIN catalog_jobs j ON j.game_id=i.id WHERE i.id=$1",
        [id],
      ),
      pool.query("SELECT * FROM published_games WHERE id=$1", [id]),
      pool.query("SELECT * FROM catalog_editorial_records WHERE game_id=$1", [
        id,
      ]),
      pool.query(
        "SELECT * FROM catalog_candidates c JOIN catalog_jobs j ON j.id=c.job_id WHERE j.game_id=$1 ORDER BY c.created_at DESC LIMIT 1",
        [id],
      ),
      pool.query(
        "SELECT * FROM game_releases WHERE game_id=$1 ORDER BY release_date NULLS LAST",
        [id],
      ),
      pool.query(
        "SELECT * FROM field_assertions WHERE game_id=$1 ORDER BY retrieved_at DESC LIMIT 300",
        [id],
      ),
      pool.query(
        "SELECT * FROM media_assets WHERE game_id=$1 ORDER BY sort_order,created_at",
        [id],
      ),
      pool.query("SELECT * FROM video_embeds WHERE game_id=$1", [id]),
      pool.query("SELECT * FROM duration_estimates WHERE game_id=$1", [id]),
      pool.query(
        "SELECT r.* FROM agent_runs r JOIN catalog_jobs j ON j.id=r.job_id WHERE j.game_id=$1 ORDER BY r.started_at DESC",
        [id],
      ),
    ]);
    if (!game.rowCount) {
      json(res, 404, { error: "Jogo não encontrado" });
      return;
    }
    const candidateRow = candidate.rows[0] || null;
    const pending = candidateRow?.payload?.game?.details;
    const pendingEvidence = candidateRow?.payload?.evidence || [];
    json(res, 200, {
      game: game.rows[0],
      published: published.rows[0] || null,
      editorial: editorial.rows[0] || null,
      candidate: candidateRow,
      releases: releases.rowCount ? releases.rows : pending?.releases || [],
      assertions: assertions.rowCount
        ? assertions.rows
        : pendingEvidence.map(
            (item: { field: string; url: string; confidence: number }) => {
              let sourceName = "URL inválida";
              try {
                sourceName = new URL(item.url).hostname;
              } catch {
                /* Kept visibly invalid for human review. */
              }
              return {
                field_path: item.field,
                source_url: item.url,
                source_name: sourceName,
                confidence: item.confidence,
              };
            },
          ),
      media: media.rowCount
        ? media.rows
        : (pending?.mediaCandidates || []).map(
            (item: {
              role: string;
              sourceUrl: string;
              sourceProvider: string;
              rightsStatus: string;
              independenceBasis: string;
              rightsUrl: string | null;
              license: string | null;
            }) => ({
              role: item.role,
              source_url: item.sourceUrl,
              source_provider: item.sourceProvider,
              rights_status: item.rightsStatus,
              independence_basis: item.independenceBasis,
              rights_url: item.rightsUrl,
              license: item.license,
              state: "candidate",
            }),
          ),
      videos: videos.rowCount ? videos.rows : pending?.videoCandidates || [],
      durations: durations.rowCount
        ? durations.rows
        : pending?.durationEstimates || [],
      runs: runs.rows,
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/games") {
    const input = await body(req);
    const title = String(input.title || "").trim();
    const priority = Number(input.priority || 0);
    if (
      title.length < 2 ||
      title.length > 300 ||
      !Number.isFinite(priority) ||
      Math.abs(priority) > 1000
    ) {
      json(res, 400, { error: "Título ou prioridade inválidos" });
      return;
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended(lower($1),0))",
        [title],
      );
      if (
        (
          await client.query(
            "SELECT 1 FROM catalog_index WHERE lower(title)=lower($1)",
            [title],
          )
        ).rowCount
      )
        throw new Error("Título já indexado; confira a edição");
      const id = randomUUID();
      await client.query(
        "INSERT INTO catalog_index(id,title,priority) VALUES($1,$2,$3)",
        [id, title, priority],
      );
      await client.query("INSERT INTO catalog_jobs(game_id) VALUES($1)", [id]);
      await client.query(
        "INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('identity_added',$1,$2,$3)",
        [id, role, JSON.stringify({ title, priority })],
      );
      await client.query("COMMIT");
      json(res, 201, { id });
    } catch (e) {
      await client.query("ROLLBACK");
      json(res, 409, { error: e instanceof Error ? e.message : "Falha" });
    } finally {
      client.release();
    }
    return;
  }
  const priorityMatch = url.pathname.match(
    /^\/api\/games\/([0-9a-f-]+)\/priority$/i,
  );
  if (req.method === "POST" && priorityMatch && isUuid(priorityMatch[1])) {
    const input = await body(req),
      priority = Number(input.priority);
    if (!Number.isFinite(priority) || Math.abs(priority) > 1000) {
      json(res, 400, { error: "Prioridade inválida" });
      return;
    }
    const changed = await pool.query(
      "UPDATE catalog_index SET priority=$2 WHERE id=$1 RETURNING id",
      [priorityMatch[1], priority],
    );
    if (!changed.rowCount) {
      json(res, 404, { error: "Jogo não encontrado" });
      return;
    }
    await pool.query(
      "INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('priority_changed',$1,$2,$3)",
      [priorityMatch[1], role, JSON.stringify({ priority })],
    );
    json(res, 200, { ok: true });
    return;
  }
  const jobMatch = url.pathname.match(/^\/api\/jobs\/([0-9a-f-]+)$/i);
  if (req.method === "POST" && jobMatch && isUuid(jobMatch[1])) {
    const input = await body(req);
    if (input.action !== "queue") {
      json(res, 400, { error: "Ação inválida" });
      return;
    }
    const changed = await pool.query(
      "UPDATE catalog_jobs SET state='queued',attempts=0,last_error=NULL,available_at=now(),updated_at=now() WHERE game_id=$1 AND (lease_until IS NULL OR lease_until<now()) RETURNING id",
      [jobMatch[1]],
    );
    if (!changed.rowCount) {
      json(res, 409, { error: "Job possui lease ativo ou não existe" });
      return;
    }
    json(res, 200, { ok: true });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/control") {
    if (levels[role] < levels.operator) {
      json(res, 403, { error: "Somente operator" });
      return;
    }
    const input = await body(req);
    if (
      !["research", "publisher"].includes(input.worker) ||
      typeof input.paused !== "boolean"
    ) {
      json(res, 400, { error: "Controle inválido" });
      return;
    }
    await pool.query(
      "UPDATE worker_controls SET paused=$2,reason=$3,updated_by=$4,updated_at=now() WHERE worker=$1",
      [input.worker, input.paused, input.reason || null, role],
    );
    await pool.query(
      "INSERT INTO catalog_events(kind,actor,payload) VALUES('worker_control',$1,$2)",
      [role, JSON.stringify(input)],
    );
    json(res, 200, { ok: true });
    return;
  }
  const decisionMatch = url.pathname.match(
    /^\/api\/candidates\/([0-9a-f-]+)\/decision$/i,
  );
  if (req.method === "POST" && decisionMatch && isUuid(decisionMatch[1])) {
    if (levels[role] < levels.reviewer) {
      json(res, 403, { error: "Somente reviewer ou superior" });
      return;
    }
    const input = await body(req);
    if (!["approved", "rejected"].includes(input.decision)) {
      json(res, 400, { error: "Decisão inválida" });
      return;
    }
    const changed = await pool.query(
      "UPDATE catalog_candidates SET human_decision=$2,human_notes=$3,human_decided_by=$4,human_decided_at=now() WHERE id=$1 AND human_decision IS NULL RETURNING job_id",
      [
        decisionMatch[1],
        input.decision,
        String(input.notes || "").slice(0, 4000),
        role,
      ],
    );
    if (!changed.rowCount) {
      json(res, 409, { error: "Candidato já decidido ou inexistente" });
      return;
    }
    if (input.decision === "rejected")
      await pool.query(
        "UPDATE catalog_jobs SET state='rejected',updated_at=now() WHERE id=$1",
        [changed.rows[0].job_id],
      );
    await pool.query(
      "INSERT INTO catalog_events(kind,actor,payload) VALUES('human_decision',$1,$2)",
      [
        role,
        JSON.stringify({
          candidateId: decisionMatch[1],
          decision: input.decision,
        }),
      ],
    );
    json(res, 200, { ok: true });
    return;
  }
  const draftMatch = url.pathname.match(/^\/api\/games\/([0-9a-f-]+)\/draft$/i);
  if (req.method === "POST" && draftMatch && isUuid(draftMatch[1])) {
    const input = await body(req);
    const candidate = input.game?.game
      ? input.game
      : {
          game: input.game,
          evidence: [],
          model: "human-curator",
          promptVersion: "manual-v1",
        };
    if (!candidate.game || candidate.game.id !== draftMatch[1]) {
      json(res, 400, {
        error: "O payload precisa conter a identidade correta",
      });
      return;
    }
    const urls = [
      ...new Set(
        (candidate.evidence || [])
          .map((e: { url?: string }) => e.url)
          .filter(Boolean),
      ),
    ];
    const job = await pool.query(
      "SELECT id FROM catalog_jobs WHERE game_id=$1",
      [draftMatch[1]],
    );
    if (!job.rowCount) {
      json(res, 404, { error: "Job não encontrado" });
      return;
    }
    await pool.query(
      "INSERT INTO catalog_candidates(job_id,payload,review,human_notes) VALUES($1,$2,$3,$4)",
      [
        job.rows[0].id,
        JSON.stringify({
          ...candidate,
          model: "human-curator",
          promptVersion: "manual-v1",
        }),
        JSON.stringify({
          approved: urls.length > 0,
          issues: urls.length ? [] : ["manual_evidence_required"],
          checkedUrls: urls,
        }),
        `Rascunho por ${role}`,
      ],
    );
    await pool.query(
      "UPDATE catalog_jobs SET state='manual_review',updated_at=now() WHERE id=$1 AND (lease_until IS NULL OR lease_until<now())",
      [job.rows[0].id],
    );
    await pool.query(
      "INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('manual_edit',$1,$2,'{}')",
      [draftMatch[1], role],
    );
    json(res, 201, { ok: true });
    return;
  }
  json(res, 404, { error: "Rota não encontrada" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(
      req.url || "/",
      `http://${req.headers.host || "localhost"}`,
    );
    if (url.pathname === "/") {
      text(res, 200, page, "text/html");
      return;
    }
    if (url.pathname === "/studio.css") {
      text(
        res,
        200,
        `${css}\naside{overflow:auto;scrollbar-gutter:stable}`,
        "text/css",
      );
      return;
    }
    if (url.pathname === "/studio.js") {
      text(res, 200, js, "text/javascript");
      return;
    }
    if (url.pathname === "/studio-review.js") {
      text(res, 200, reviewJs, "text/javascript");
      return;
    }
    if (url.pathname === "/health/ready") {
      const ok = await pool.query("SELECT 1");
      json(res, ok.rowCount ? 200 : 503, { ok: Boolean(ok.rowCount) });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    json(res, 404, { error: "Não encontrado" });
  } catch (error) {
    console.error(error);
    json(res, 500, {
      error: error instanceof Error ? error.message : "Erro interno",
    });
  }
});
server.listen(port, host, () =>
  console.log(
    JSON.stringify({
      event: "catalog_studio_ready",
      url: `http://${host}:${port}`,
    }),
  ),
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () =>
    server.close(() => pool.end().finally(() => process.exit(0))),
  );
