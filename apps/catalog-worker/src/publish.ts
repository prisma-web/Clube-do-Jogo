import { database } from "./db.ts";
import {
  validateCandidate,
  isApprovedReview,
} from "../../../packages/catalog-core/src/index.ts";
import { persistRichCandidate } from "./persist-rich.ts";
const db = database("publisher");
const client = await db.connect();
try {
  await client.query("BEGIN");
  const {
    rows: [candidate],
  } = await client.query(
    `SELECT c.*,j.game_id FROM catalog_candidates c JOIN catalog_jobs j ON j.id=c.job_id WHERE c.id=$1 AND j.state='manual_review' AND c.human_decision='approved' AND NOT EXISTS(SELECT 1 FROM catalog_candidates newer WHERE newer.job_id=c.job_id AND newer.created_at>c.created_at) FOR UPDATE OF j`,
    [process.argv[2]],
  );
  if (!candidate) throw new Error("Candidate not ready");
  if (candidate.payload.game.id !== candidate.game_id)
    throw new Error("Candidate identity mismatch");
  const allowedHosts = (await client.query("SELECT host FROM source_policies WHERE enabled AND access_mode<>'blocked'")).rows.map((row) => row.host as string);
  const errors = validateCandidate(candidate.payload, allowedHosts);
  const media = [
    candidate.payload.game.image_url,
    ...candidate.payload.game.screenshot_urls,
    candidate.payload.game.trailer_url,
  ].filter(Boolean);
  for (const url of media) {
    const base = process.env.CATALOG_MEDIA_PUBLIC_URL?.replace(/\/$/, "");
    if (!base || !url.startsWith(`${base}/`))
      throw Error("Media must use the configured owned origin");
    const key = url.slice(base.length + 1);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      key,
    ]);
    const {
      rows: [manifest],
    } = await client.query(
      "SELECT * FROM media_manifests WHERE object_key=$1 AND game_id=$2 AND status='active' AND rights_url IS NOT NULL AND attribution IS NOT NULL",
      [key, candidate.game_id],
    );
    if (!manifest) throw Error("Media has no active rights manifest");
  }
  if (errors.length || !isApprovedReview(candidate.review))
    throw new Error("Candidate requires corrections or human review");
  const {
    rows: [previous],
  } = await client.query(
    "SELECT revision FROM published_games WHERE id=$1 FOR UPDATE",
    [candidate.game_id],
  );
  const revision = (previous?.revision || 0) + 1;
  await persistRichCandidate(client, candidate.id, candidate.payload, revision);
  const publicDetails = candidate.payload.game.details ? { ...candidate.payload.game.details, mediaCandidates: [], videoCandidates: [] } : undefined;
  const payload = { ...candidate.payload.game, ...(publicDetails ? { details: publicDetails } : {}), revision };
  await client.query("UPDATE catalog_index SET aliases=$2 WHERE id=$1", [
    candidate.game_id,
    payload.aliases,
  ]);
  await client.query(
    "INSERT INTO catalog_versions(game_id,revision,payload,evidence,candidate_id) VALUES($1,$2,$3,$4,$5)",
    [
      candidate.game_id,
      revision,
      JSON.stringify(payload),
      JSON.stringify(candidate.payload.evidence),
      candidate.id,
    ],
  );
  await client.query("INSERT INTO catalog_events(kind,game_id,actor,payload) VALUES('published',$1,'catalog_publisher',$2)", [candidate.game_id, JSON.stringify({ revision, candidateId: candidate.id })]);
  await client.query(
    "INSERT INTO published_games(id,payload,revision) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,revision=EXCLUDED.revision,published_at=now()",
    [candidate.game_id, JSON.stringify(payload), revision],
  );
  await client.query(
    "UPDATE catalog_jobs SET state='published',updated_at=now() WHERE id=$1",
    [candidate.job_id],
  );
  await client.query("COMMIT");
  console.log(
    JSON.stringify({ event: "published", game: candidate.game_id, revision }),
  );
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await db.end();
}
