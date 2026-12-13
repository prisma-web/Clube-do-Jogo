import { createHash } from "node:crypto";
import { PRIVATE_IMMUTABLE_CACHE } from "../../apps/web/src/lib/media-s3.ts";
import { probeImage } from "../../packages/domain/src/media-image.ts";
import { noteImageKey, noteImageKeyOwnedBy } from "../../packages/domain/src/note-image.ts";

const DATA_URL = /^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/]*={0,2})$/;
const TABLES = [
  { name: "game_notes", id: ["id"] },
  { name: "cycle_note_snapshots", id: ["club_id", "cycle_month", "note_id"] },
];

function imageType(bytes) {
  if (bytes.length >= 10 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString("latin1"))) return "image/gif";
  return probeImage(bytes)?.type ?? null;
}

const placeholders = (count, from) => Array.from({ length: count }, (_, index) => `$${index + from}`).join(", ");

async function moveTable(db, storage, table, { execute, batch }) {
  const counts = { found: 0, uploaded: 0, alreadyStored: 0, updated: 0, changedMeanwhile: 0, wouldMove: 0, skipped: 0, bytes: 0, reasons: {} };
  const order = table.id.join(", ");
  const skip = (reason) => {
    counts.skipped++;
    counts.reasons[reason] = (counts.reasons[reason] || 0) + 1;
  };
  let after = null;
  for (;;) {
    const keyset = after ? `AND (${order}) > (${placeholders(table.id.length, 2)})` : "";
    const { rows } = await db.query(
      `SELECT ${table.id.map((column) => `${column} AS "k_${column}"`).join(", ")}, user_id::text AS user_id, image_data_url
       FROM public.${table.name} WHERE image_data_url IS NOT NULL AND image_key IS NULL ${keyset} ORDER BY ${order} LIMIT $1`,
      [batch, ...(after ?? [])],
    );
    if (!rows.length) return counts;
    after = table.id.map((column) => rows.at(-1)[`k_${column}`]);
    for (const row of rows) {
      counts.found++;
      const match = DATA_URL.exec(row.image_data_url);
      if (!match) {
        skip("not_data_url");
        continue;
      }
      const bytes = Buffer.from(match[1], "base64");
      const type = imageType(bytes);
      if (!type) {
        skip("unreadable");
        continue;
      }
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const key = noteImageKey(row.user_id, sha256, type);
      if (!noteImageKeyOwnedBy(key, row.user_id)) {
        skip("owner");
        continue;
      }
      counts.bytes += bytes.length;
      if (!execute) {
        counts.wouldMove++;
        continue;
      }
      if (await storage.head(key)) counts.alreadyStored++;
      else {
        await storage.put(key, bytes, { contentType: type, cacheControl: PRIVATE_IMMUTABLE_CACHE, sha256 });
        counts.uploaded++;
      }
      const matchRow = table.id.map((column, index) => `${column} = $${index + 3}`).join(" AND ");
      const result = await db.query(
        `UPDATE public.${table.name} SET image_key = $1, image_data_url = NULL
         WHERE ${matchRow} AND image_key IS NULL AND image_data_url = $2`,
        [key, row.image_data_url, ...table.id.map((column) => row[`k_${column}`])],
      );
      if (result.rowCount === 1) counts.updated++;
      else counts.changedMeanwhile++;
    }
  }
}

export async function moveNoteImages(db, storage, { execute = false, batch = 25 } = {}) {
  const tables = {};
  for (const table of TABLES) tables[table.name] = await moveTable(db, storage, table, { execute, batch });
  const { rows } = await db.query(
    `SELECT (SELECT count(*) FROM public.game_notes WHERE image_data_url IS NOT NULL)::int AS notes_left,
            (SELECT count(*) FROM public.cycle_note_snapshots WHERE image_data_url IS NOT NULL)::int AS snapshots_left,
            (SELECT coalesce(sum(octet_length(image_data_url)), 0) FROM public.game_notes)::int AS notes_bytes_left`,
  );
  return { mode: execute ? "execute" : "dry-run", tables, remaining: rows[0] };
}
