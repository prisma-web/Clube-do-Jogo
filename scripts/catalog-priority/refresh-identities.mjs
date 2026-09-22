// Refreshes only the index from verified cached redirects. Never edits collector catalog.json.
import { readFile, writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { readRedirects } from "./redirects.mjs";
import { rankGames, identity } from "./rank.mjs";
const directory = resolve(
  process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp",
);
const indexPath = resolve(directory, "priority-index.json");
const index = JSON.parse(await readFile(indexPath, "utf8"));
const records = JSON.parse(
  await readFile(".local/catalog-priority/records.json", "utf8"),
);
const redirects = await readRedirects(directory);
const initial = index.games.filter((game) => game.existingPool);
const games = rankGames(
  records,
  initial,
  new Date(index.generatedAt),
  redirects,
);
if (games.length !== 10000)
  throw new Error("Identity cleanup must retain ten thousand games");
const changes = Object.entries(redirects).map(([from, to]) => ({
  from,
  to,
  evidence: `cache/entities/${from}.json`,
  retainedId: games.find((game) => game.qid === to)?.id || null,
  duplicateId: identity(to),
}));
const result = {
  ...index,
  games,
  identityReview: {
    at: new Date().toISOString(),
    redirects: changes,
    rule: "Canonicalize observed Wikidata redirects, retain tested UUIDs, never merge by title",
  },
};
async function atomic(path, data) {
  await writeFile(path + ".tmp", data);
  await rename(path + ".tmp", path);
}
await atomic(indexPath, JSON.stringify(result));
await atomic(
  resolve("data/catalog/priority-index-20260922.json.gz"),
  gzipSync(JSON.stringify(result), { level: 9 }),
);
const output = resolve(
  "../Outputs",
  `catalogo-prioridades-10000-identidades-revisadas-2026-09-22-${Date.now()}.tsv`,
);
const clean = (value) => String(value ?? "").replace(/[\t\r\n]/g, " ");
await writeFile(
  output,
  [
    "rank\ttitle\twikidata_id\tcatalog_id\tlane\tsitelinks\tpageviews_window_total\tpageviews_days\tpageviews_window\tpublication_date_signal_not_exact",
    ...games.map((game) =>
      [
        game.rank,
        game.title,
        game.qid,
        game.id,
        game.lane,
        game.signals.sitelinks,
        game.signals.pageviews7d,
        game.signals.pageviewsDays,
        game.signals.pageviewsWindow?.join(" to "),
        game.signals.earliestPublicationDate,
      ]
        .map(clean)
        .join("\t"),
    ),
  ].join("\n"),
);
console.log(
  JSON.stringify({ count: games.length, redirects: changes, output }, null, 2),
);
