import { randomUUID } from "node:crypto";
import { database } from "./db.ts";
import { uuidPattern } from "../../../packages/catalog-contracts/src/index.ts";
const [action, value, priorityValue, popularityValue] = process.argv.slice(2);
if (!["add", "prioritize", "refresh"].includes(action) || !value)
  throw Error(
    'Usage: index-admin.ts add "TITLE" [PRIORITY] | prioritize UUID PRIORITY [POPULARITY_0_100] | refresh UUID',
  );
const db = database(),
  client = await db.connect();
try {
  await client.query("BEGIN");
  const priority = Number(priorityValue ?? 0),
    popularity = Number(popularityValue ?? 0);
  if (
    !Number.isFinite(priority) ||
    Math.abs(priority) > 1000 ||
    !Number.isFinite(popularity) ||
    popularity < 0 ||
    popularity > 100
  )
    throw Error("Invalid priority/popularity");
  if (action === "add") {
    const title = value.trim();
    if (title.length < 2 || title.length > 300)
      throw Error("Title must contain 2–300 characters");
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
      throw Error(
        "Title already indexed; review edition identity instead of duplicating",
      );
    const id = randomUUID();
    await client.query(
      "INSERT INTO catalog_index(id,title,priority) VALUES($1,$2,$3)",
      [id, title, priority],
    );
    await client.query("INSERT INTO catalog_jobs(game_id) VALUES($1)", [id]);
    console.log(
      JSON.stringify({ event: "identity_added", id, title, priority }),
    );
  } else {
    if (!uuidPattern.test(value)) throw Error("Invalid catalog UUID");
    const found = await client.query(
      "SELECT id FROM catalog_index WHERE id=$1",
      [value],
    );
    if (!found.rowCount) throw Error("Identity not allowlisted");
    if (action === "prioritize")
      await client.query(
        "UPDATE catalog_index SET priority=$2,popularity=$3 WHERE id=$1",
        [value, priority, popularity],
      );
    else {
      const updated = await client.query(
        "UPDATE catalog_jobs SET state='queued',attempts=0,available_at=now(),last_error=NULL WHERE game_id=$1 AND (lease_until IS NULL OR lease_until<now()) RETURNING id",
        [value],
      );
      if (!updated.rowCount)
        throw Error(
          "Job has an active lease or is missing; no takeover performed",
        );
    }
    console.log(JSON.stringify({ event: `identity_${action}`, id: value }));
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await db.end();
}
