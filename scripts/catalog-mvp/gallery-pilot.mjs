// Prepare a small isolated snapshot; never modifies the source catalog.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const source = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
const destination = resolve(process.argv[2] || `.local/catalog-gallery-pilot-${Date.now()}`);
if (source === destination) throw Error("Pilot must be isolated");
const state = JSON.parse(await readFile(join(source, "catalog.json"), "utf8"));
const titles = ["Hades", "Hades II", "Hollow Knight", "Celeste", "Portal 2", "Elden Ring", "Stardew Valley", "The Legend of Zelda: Tears of the Kingdom", "The Legend of Zelda: Breath of the Wild", "Pokémon Legends: Arceus", "Super Mario Odyssey", "Metroid Dread", "Resident Evil 2", "Final Fantasy VII", "Shadow of the Colossus", "Sonic Adventure", "Halo: Combat Evolved", "Super Mario 64", "Bloodborne", "Demon’s Souls"];
const selected = state.games.filter((g) => titles.includes(g.title));
if (selected.length < 18) throw Error(`Expected at least 18 known games, got ${selected.length}`);
await mkdir(destination, { recursive: true });
await mkdir(join(destination, "covers"), { recursive: true });
await mkdir(join(destination, "cache/entities"), { recursive: true });
const legacy = JSON.parse(await readFile(join(source, "cache/entities.json"), "utf8").catch(() => "{}"));
for (const game of selected) {
  const file = `${game.qid}.json`;
  try { await copyFile(join(source, "cache/entities", file), join(destination, "cache/entities", file)); }
  catch (error) { if (error.code !== "ENOENT") throw error; if (legacy[game.qid]) await writeFile(join(destination, "cache/entities", file), JSON.stringify(legacy[game.qid])); }
  if (game.image_url) await copyFile(join(source, "covers", game.id + ".webp"), join(destination, "covers", game.id + ".webp"));
  // Pilot baseline is cover+trailer only, to exercise gallery acquisition uniformly.
  game.screenshot_urls = [];
  game.provenance.gallery = [];
  delete game.provenance.mediaRefinement;
}
const ids = new Set(selected.map((g) => g.id));
await writeFile(join(destination, "catalog.json"), JSON.stringify({ ...state, games: selected, jobs: state.jobs.filter((j) => ids.has(j.id)), requests: 0, bytes: 0, cooldowns: {}, stats: { total: selected.length } }), { flag: "wx" });
console.log(JSON.stringify({ destination, games: selected.map((g) => g.title) }));
