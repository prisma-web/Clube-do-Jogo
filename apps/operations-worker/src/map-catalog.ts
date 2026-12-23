import pg from "pg";
import { logLostConnection } from "../../../packages/catalog-core/src/lost-connections.ts";
import { uuidPattern } from "../../../packages/catalog-contracts/src/index.ts";
const [catalogId, legacyId] = process.argv.slice(2, 4).map((id) => id?.toLowerCase()),
  apply = process.argv[4];
if (!uuidPattern.test(catalogId || "") || !uuidPattern.test(legacyId || ""))
  throw Error(
    "Usage: map-catalog.ts CATALOG_UUID EXISTING_GAME_UUID [--apply]",
  );
if (!process.env.APP_DATABASE_URL || !process.env.CATALOG_DATABASE_URL)
  throw Error(
    "Both app and catalog admin connections must be explicitly configured",
  );
const app = new pg.Client({ connectionString: process.env.APP_DATABASE_URL }),
  catalog = new pg.Client({
    connectionString: process.env.CATALOG_DATABASE_URL,
  });
logLostConnection(app, "App");
logLostConnection(catalog, "Catalog");
await app.connect();
await catalog.connect();
try {
  const {
    rows: [canonical],
  } = await catalog.query("SELECT id,title FROM catalog_index WHERE id=$1", [
    catalogId,
  ]);
  if (!canonical) throw Error("Catalog identity not found");
  await app.query("BEGIN");
  const {
    rows: [legacy],
  } = await app.query(
    "SELECT id,title,release_year,igdb_id FROM games WHERE id=$1 FOR UPDATE",
    [legacyId],
  );
  if (!legacy) throw Error("Existing game not found");
  const { rows: links } = await app.query(
    "SELECT * FROM catalog_game_links WHERE catalog_id=$1 OR game_id=$2 FOR UPDATE",
    [catalogId, legacyId],
  );
  const { rows: visitorLinks } = await catalog.query(
    "SELECT catalog_id,game_id FROM production_game_links WHERE reverted_at IS NULL AND (catalog_id=$1 OR game_id=$2)",
    [catalogId, legacyId],
  );
  if (
    [...links, ...visitorLinks].some(
      (link) => link.catalog_id !== catalogId || link.game_id !== legacyId,
    )
  )
    throw Error("An existing mapping conflicts; no records were merged");
  if (
    catalogId !== legacyId &&
    (await app.query("SELECT 1 FROM games WHERE id=$1", [catalogId])).rowCount
  )
    throw Error(
      "Both app identities exist; relational reconciliation is required before mapping",
    );
  console.log(
    JSON.stringify({
      event: "mapping_preview",
      canonical,
      legacy,
      confirmationRequired: apply !== "--apply",
    }),
  );
  if (apply === "--apply") {
    const {
      rows: [previous],
    } = await app.query("SELECT to_jsonb(g) AS game FROM games g WHERE id=$1", [
      legacyId,
    ]);
    await app.query(
      "INSERT INTO catalog_game_links(catalog_id,game_id,revision) VALUES($1,$2,0) ON CONFLICT(catalog_id) DO NOTHING",
      [catalogId, legacyId],
    );
    const {
      rows: [club],
    } = await app.query(
      "SELECT game_id FROM catalog_game_links WHERE catalog_id=$1",
      [catalogId],
    );
    if (club?.game_id !== legacyId)
      throw Error("Another mapping took this catalog identity; no records were merged");
    await catalog.query("SELECT 1");
    await app.query("COMMIT");
    let visitors: { catalog_id: string } | undefined;
    try {
      await catalog.query(
        `INSERT INTO production_game_links(catalog_id,game_id,previous_game) VALUES($1,$2,$3)
         ON CONFLICT(game_id) WHERE reverted_at IS NULL DO NOTHING`,
        [catalogId, legacyId, previous.game],
      );
      ({
        rows: [visitors],
      } = await catalog.query<{ catalog_id: string }>(
        "SELECT catalog_id FROM production_game_links WHERE game_id=$1 AND reverted_at IS NULL",
        [legacyId],
      ));
    } catch (error) {
      throw Error(
        `Members now see the link, but visitors' link was not saved (${(error as Error).message}): run again`,
      );
    }
    if (!visitors)
      throw Error("Members now see the link, but visitors' link was not saved: run again");
    if (visitors.catalog_id !== catalogId)
      throw Error(
        "Members now see the link, but visitors' link points elsewhere: revert it in production_game_links and run again",
      );
    console.log(
      JSON.stringify({
        event: "mapping_applied",
        catalogId,
        legacyId,
        existingRelationshipsUnchanged: true,
      }),
    );
  } else await app.query("ROLLBACK");
} catch (error) {
  await app.query("ROLLBACK");
  throw error;
} finally {
  await app.end();
  await catalog.end();
}
