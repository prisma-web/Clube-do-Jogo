import { database } from "./db.ts";
import { s3Storage } from "./storage.ts";
import pg from "pg";
import { logLostConnection } from "../../../packages/catalog-core/src/lost-connections.ts";
import { mediaPurger } from "./purge-media.ts";
const [key, reason, confirmation] = process.argv.slice(2);
if (!key || !reason || reason.length > 2000)
  throw Error("Usage: takedown.ts OBJECT_KEY REASON [--apply]");
const db = database();
const client = await db.connect();
let app: pg.Client | undefined;
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    key,
  ]);
  const {
    rows: [manifest],
  } = await client.query(
    "SELECT * FROM media_manifests WHERE object_key=$1 FOR UPDATE",
    [key],
  );
  if (!manifest) throw Error("Object not present in catalog manifest");
  if (confirmation !== "--apply") {
    console.log(
      JSON.stringify({
        event: "takedown_preview",
        key,
        gameId: manifest.game_id,
        status: manifest.status,
        reason,
      }),
    );
    await client.query("ROLLBACK");
  } else {
    const purge = mediaPurger();
    if (!process.env.APP_DATABASE_URL)
      throw Error(
        "APP_DATABASE_URL is required to invalidate materialized game references",
      );
    app = new pg.Client({
      connectionString: process.env.APP_DATABASE_URL,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
    });
    logLostConnection(app, "App");
    await app.connect();
    const base = process.env.CATALOG_MEDIA_PUBLIC_URL;
    if (!base)
      throw Error(
        "CATALOG_MEDIA_PUBLIC_URL is required to identify published references",
      );
    const url = `${base.replace(/\/$/, "")}/${key}`;
    await client.query(
      "UPDATE media_manifests SET status='removed' WHERE object_key=$1",
      [key],
    );
    const {
      rows: [published],
    } = await client.query(
      "SELECT * FROM published_games WHERE id=$1 FOR UPDATE",
      [manifest.game_id],
    );
    let currentPayload = published?.payload;
    if (
      published &&
      [
        published.payload.image_url,
        ...published.payload.screenshot_urls,
        published.payload.trailer_url,
      ].includes(url)
    ) {
      const payload = {
        ...published.payload,
        revision: published.revision + 1,
        image_url:
          published.payload.image_url === url
            ? null
            : published.payload.image_url,
        screenshot_urls: published.payload.screenshot_urls.filter(
          (item: string) => item !== url,
        ),
        trailer_url:
          published.payload.trailer_url === url
            ? null
            : published.payload.trailer_url,
      };
      currentPayload = payload;
      await client.query(
        "INSERT INTO catalog_versions(game_id,revision,payload,evidence,candidate_id) SELECT game_id,$2,$3,evidence,candidate_id FROM catalog_versions WHERE game_id=$1 AND revision=$4",
        [
          manifest.game_id,
          payload.revision,
          JSON.stringify(payload),
          published.revision,
        ],
      );
      await client.query(
        "UPDATE published_games SET payload=$2,revision=$3,published_at=now() WHERE id=$1",
        [manifest.game_id, JSON.stringify(payload), payload.revision],
      );
    }
    await client.query(
      "INSERT INTO catalog_audit_events(action,game_id,payload) VALUES('media.takedown',$1,$2)",
      [manifest.game_id, JSON.stringify({ key, reason })],
    );
    await app.query("SELECT 1");
    await client.query("COMMIT");
    if (currentPayload)
      await app.query("SELECT public.project_catalog_game($1::jsonb)", [
        JSON.stringify(currentPayload),
      ]);
    await s3Storage().remove!(key);
    await purge(url);
    await client.query(
      "INSERT INTO catalog_audit_events(action,game_id,payload) VALUES('media.takedown_completed',$1,$2)",
      [manifest.game_id, JSON.stringify({ key })],
    );
    console.log(
      JSON.stringify({
        event: "media_removed",
        key,
        cdnPurgeRequired: false,
        projectionRefreshRequired: false,
      }),
    );
  }
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await app?.end();
  await db.end();
}
