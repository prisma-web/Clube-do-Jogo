// Exports what clubs asked for (custom_game_suggestions(): club custom games grouped by title,
// with a demand score) to a JSON file the catalog jobs and the local studio read
// (/mvp/requests, "Pedidos dos clubes"). Read-only.
//
//   npm run custom-games:export                      local app database -> .local/catalog-mvp/club-requests.json
//   npm run custom-games:export -- --out file.json
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npm run custom-games:export -- --production --out file.json
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { option, serviceClient } from "./service.mjs";

const args = process.argv.slice(2);
const out = resolve(option(args, "out") || resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp", "club-requests.json"));
const { client, target } = serviceClient(args);
const { data, error } = await client.rpc("custom_game_suggestions");
if (error) {
  console.error(`custom_game_suggestions failed (${target}): ${error.message}`);
  process.exit(1);
}
const file = { exported_at: new Date().toISOString(), source: target === "local" ? "local" : "production", requests: data || [] };
await mkdir(dirname(out), { recursive: true });
// Written next to the target and renamed, so a reader never sees half a file.
await writeFile(`${out}.tmp`, `${JSON.stringify(file, null, 2)}\n`);
await rename(`${out}.tmp`, out);
console.log(`${file.requests.length} pedido(s) de ${target} em ${out}`);
for (const row of file.requests.slice(0, 10))
  console.log(`  ${String(row.demand).padStart(5)}  ${row.title}${row.release_year ? ` (${row.release_year})` : ""} · ${row.clubs} clube(s), ${row.people} pessoa(s)`);
