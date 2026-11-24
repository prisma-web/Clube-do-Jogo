// Replaces a club custom game with its official catalog game everywhere (merge_custom_game):
// votes, cycles, comments, diary, statuses, notes, lists, favorites, snapshots and undo records
// move in one transaction; the custom row stays, marked merged_into, for audit. Dry run by default.
//
//   npm run custom-games:merge -- --custom <custom game id> --official <catalog id or app game id>
//   npm run custom-games:merge -- --custom … --official … --execute
//   (production: add --production with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment)
//
// The official game must already be in the app's games table (projected from the catalog):
// opening /jogos/<catalog id> once, or any search that lists it, projects it.
import { option, serviceClient } from "./service.mjs";

const args = process.argv.slice(2);
const customId = option(args, "custom");
const officialArg = option(args, "official");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (!uuid.test(customId || "") || !uuid.test(officialArg || "")) {
  console.error("Use: --custom <uuid> --official <uuid> [--execute] [--production]");
  process.exit(2);
}
const { client, target } = serviceClient(args);
const game = async (id) => {
  const { data, error } = await client.from("games").select("id,title,release_year,custom_club_id,merged_into").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
};
const custom = await game(customId);
if (!custom?.custom_club_id) {
  console.error(`${customId} is not a club custom game (${target}).`);
  process.exit(1);
}
// A catalog id maps to the app game id through catalog_game_links (they are usually equal).
const { data: link, error: linkError } = await client.from("catalog_game_links").select("game_id").eq("catalog_id", officialArg).maybeSingle();
if (linkError) throw linkError;
const official = await game(link?.game_id || officialArg);
if (!official || official.custom_club_id) {
  console.error(`The official game ${officialArg} is not in the app yet (${target}). Open /jogos/${officialArg} once to project it, then run again.`);
  process.exit(1);
}
console.log(`${target}: "${custom.title}"${custom.release_year ? ` (${custom.release_year})` : ""} [${custom.id}]`);
console.log(`  -> "${official.title}"${official.release_year ? ` (${official.release_year})` : ""} [${official.id}]`);
if (custom.merged_into) console.log(`  already merged into ${custom.merged_into}`);
if (!args.includes("--execute")) {
  console.log("Dry run: nothing changed. Add --execute to move every reference.");
  process.exit(0);
}
const { data, error } = await client.rpc("merge_custom_game", { custom_game: custom.id, official_game: official.id });
if (error) {
  console.error(`merge_custom_game failed: ${error.message}${error.hint ? ` (${error.hint})` : ""}`);
  process.exit(1);
}
console.log(JSON.stringify(data, null, 2));
