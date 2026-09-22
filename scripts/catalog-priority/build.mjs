// One network request at a time; lightweight identity/popularity signals only, never media or LLM.
import { readFile, writeFile, mkdir, rename, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { rankGames } from "./rank.mjs";
import { readRedirects } from "./redirects.mjs";

const root = process.cwd();
const directory = resolve(
  process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp",
);
const cache = resolve(root, ".local/catalog-priority/cache");
const checkpoint = resolve(root, ".local/catalog-priority/records.json");
await mkdir(cache, { recursive: true });
await mkdir(directory, { recursive: true });
const localGames = JSON.parse(
  await readFile(resolve(directory, "catalog.json"), "utf8"),
).games;
const originalIds = new Set(
  gunzipSync(
    await readFile(resolve(root, "data/catalog/pilot-20260908.jsonl.gz")),
  )
    .toString()
    .trim()
    .split("\n")
    .map(JSON.parse)
    .slice(1)
    .filter((row) => row.table === "catalog_index")
    .map((row) => JSON.parse(row.rowJson).id),
);
const existing = localGames.filter((game) => originalIds.has(game.id));
const redirects = await readRedirects(directory);
const records = new Map();
const startedAt = new Date().toISOString();
const errors = [];
let requests = 0,
  receivedBytes = 0,
  lastRequest = 0;
const agent =
  "ClubeCatalogPriority/1.0 (https://github.com/prisma-web/Clube-do-Jogo)";
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function atomic(path, value) {
  await writeFile(
    path + ".tmp",
    typeof value === "string" || Buffer.isBuffer(value)
      ? value
      : JSON.stringify(value),
  );
  await rename(path + ".tmp", path);
}
async function json(url) {
  const name = createHash("sha256").update(String(url)).digest("hex") + ".json";
  const path = resolve(cache, name);
  try {
    const ttl =
      new URL(url).hostname === "en.wikipedia.org" ? 86400000 : 7 * 86400000;
    if (Date.now() - (await stat(path)).mtimeMs < ttl)
      return JSON.parse(await readFile(path, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    await pause(Math.max(0, 1400 - (Date.now() - lastRequest)));
    lastRequest = Date.now();
    requests++;
    const response = await fetch(url, {
      headers: { "User-Agent": agent, Accept: "application/json" },
      signal: AbortSignal.timeout(65000),
    });
    if ([429, 503].includes(response.status)) {
      const retry = response.headers.get("retry-after");
      const delay =
        retry && /^\d+$/.test(retry)
          ? Number(retry) * 1000
          : retry
            ? Math.max(5000, Date.parse(retry) - Date.now())
            : 10000 * 2 ** attempt;
      if (delay > 120000)
        throw new Error(`Source requests a ${delay}ms pause; resume later`);
      console.log(
        JSON.stringify({
          event: "source-cooldown",
          status: response.status,
          delay,
        }),
      );
      await response.body?.cancel();
      await pause(delay);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}: ${new URL(url).hostname}`);
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 8_000_000)
        throw new Error("Response exceeds lightweight index bound");
      chunks.push(chunk);
    }
    receivedBytes += bytes;
    const result = JSON.parse(Buffer.concat(chunks).toString());
    if (result.error)
      throw new Error(`API ${result.error.code}: ${result.error.info}`);
    await atomic(path, result);
    return result;
  }
  throw new Error("Source remains throttled; retry the resumable index later");
}
async function sparql(query) {
  const url = new URL("https://query.wikidata.org/sparql");
  url.searchParams.set("query", query);
  url.searchParams.set("format", "json");
  return (await json(url)).results.bindings;
}
function accept(rows) {
  for (const row of rows) {
    const qid = row.game.value.split("/").at(-1);
    const before = records.get(qid) || {
      qid,
      title: row.name.value,
      aliases: [],
      signals: {},
    };
    before.signals.sitelinks = Number(row.links.value);
    if (row.date) before.signals.earliestPublicationDate = row.date.value;
    records.set(qid, before);
  }
}
async function save(phase) {
  await atomic(checkpoint, [...records.values()]);
  const games = rankGames(
    [...records.values()],
    existing,
    new Date(),
    redirects,
  );
  const result = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    phase,
    methodology: {
      purpose:
        "Acquisition priority heuristic, not a definitive top games/player-count ranking",
      historical:
        "Total Wikimedia sitelinks on Wikidata; includes sister projects, not only Wikipedia languages",
      current:
        "Last seven available daily pageview counts on English Wikipedia, only for measured candidates; missing is unknown, never zero",
      recent:
        "Earliest Wikidata publication date in the last year or next two years, minimum five sitelinks; not necessarily full release",
      order:
        "Preserve tested 100; complete 200 historical anchors; interleave historical/current/historical/recent; deduplicate QIDs",
      biases: [
        "English labels and Wikipedia coverage",
        "Wikidata direct instance-of videogame classification",
        "Sitelinks measure documentation breadth, not sales or players",
        "Current attention is sampled and can reflect news unrelated to quality",
        "Recent/future dates can be incomplete or change",
      ],
    },
    sources: [
      "https://query.wikidata.org/sparql",
      "https://www.wikidata.org/w/api.php",
      "https://en.wikipedia.org/w/api.php",
    ],
    metrics: {
      startedAt,
      requests,
      receivedBytes,
      candidates: records.size,
      pageviewsMeasured: games.filter(
        (g) => g.signals.pageviews7d !== undefined,
      ).length,
      errors,
    },
    games,
  };
  await atomic(resolve(directory, "priority-index.json"), result);
  console.log(
    JSON.stringify({
      event: "index-checkpoint",
      phase,
      games: games.length,
      candidates: records.size,
      requests,
    }),
  );
  return result;
}

// Partitioned queries avoid a global ORDER BY over the entire game graph.
for (const [minimum, maximum] of [
  [36, 10000],
  [20, 35],
  [10, 19],
  [5, 9],
  [3, 4],
  [2, 2],
  [1, 1],
]) {
  for (let offset = 0; offset <= 12000; offset += 1500) {
    const filter =
      minimum === 36
        ? "?links > 35"
        : `?links >= ${minimum} && ?links <= ${maximum}`;
    const query = `SELECT ?game ?links ?name WHERE { ?game wikibase:sitelinks ?links . FILTER(${filter}) ?game wdt:P31 wd:Q7889 . ?game rdfs:label ?name FILTER(LANG(?name)="en") } LIMIT 1500${offset ? ` OFFSET ${offset}` : ""}`;
    const rows = await sparql(query);
    accept(rows);
    await save(`identities-${minimum}-${offset}`);
    if (rows.length < 1500 || records.size >= 11000) break;
  }
  if (records.size >= 11000) break;
}

// Include prominent recent and announced games even if outside the durable initial slice.
const now = new Date();
const start = new Date(now.getTime() - 365 * 86400000)
  .toISOString()
  .slice(0, 10);
const end = new Date(now.getTime() + 730 * 86400000).toISOString().slice(0, 10);
try {
  const rows = await sparql(`SELECT DISTINCT ?game ?links ?name ?date WHERE {
    ?game wdt:P577 ?date . FILTER(?date >= "${start}T00:00:00Z"^^xsd:dateTime && ?date <= "${end}T00:00:00Z"^^xsd:dateTime)
    ?game wdt:P31 wd:Q7889; wikibase:sitelinks ?links; rdfs:label ?name . FILTER(?links >= 5 && LANG(?name)="en")
    FILTER NOT EXISTS { ?game wdt:P577 ?earlier FILTER(?earlier < ?date) }
  } LIMIT 1000`);
  accept(rows);
} catch (error) {
  errors.push({ stage: "recent-dates", error: error.message });
}
await save("identities-complete");

// Sample current attention for the strongest 1,500 durable candidates plus tested/recent games.
const ranked = rankGames(
  [...records.values()],
  existing,
  new Date(),
  redirects,
);
const sample = [
  ...new Set([
    ...ranked.slice(0, 1500).map((g) => g.qid),
    ...[...records.values()]
      .filter((g) => g.signals.earliestPublicationDate)
      .map((g) => g.qid),
  ]),
];
for (let offset = 0; offset < sample.length; offset += 50) {
  try {
    const url = new URL("https://www.wikidata.org/w/api.php");
    url.search = new URLSearchParams({
      action: "wbgetentities",
      ids: sample.slice(offset, offset + 50).join("|"),
      props: "sitelinks",
      sitefilter: "enwiki",
      format: "json",
    });
    const data = await json(url);
    const titles = Object.values(data.entities).flatMap((entity) => {
      const title = entity.sitelinks?.enwiki?.title;
      if (title && records.has(entity.id))
        records.get(entity.id).signals.enwikiTitle = title;
      return title ? [title] : [];
    });
    if (titles.length) {
      const viewsUrl = new URL("https://en.wikipedia.org/w/api.php");
      viewsUrl.search = new URLSearchParams({
        action: "query",
        prop: "pageviews",
        pvipdays: "7",
        titles: titles.join("|"),
        format: "json",
        formatversion: "2",
      });
      const views = await json(viewsUrl);
      const byTitle = new Map(
        Object.values(views.query?.pages || {}).map((p) => [p.title, p]),
      );
      for (const record of records.values()) {
        const page = byTitle.get(record.signals.enwikiTitle);
        if (!page?.pageviews) continue;
        const days = Object.entries(page.pageviews).filter(([, count]) =>
          Number.isInteger(count),
        );
        if (!days.length) continue;
        record.signals.pageviews7d = days.reduce(
          (sum, [, count]) => sum + count,
          0,
        );
        record.signals.pageviewsDays = days.length;
        record.signals.pageviewsWindow = [days[0][0], days.at(-1)[0]];
      }
    }
    await save(`attention-${offset + 50}`);
  } catch (error) {
    errors.push({ stage: `attention-${offset}`, error: error.message });
    console.log(JSON.stringify(errors.at(-1)));
  }
}
const result = await save("complete");
if (result.games.length !== 10000)
  throw new Error(`Expected 10000 identities; got ${result.games.length}`);
await atomic(
  resolve(root, "data/catalog/priority-index-20260922.json.gz"),
  gzipSync(JSON.stringify(result), { level: 9 }),
);
const output = resolve(
  root,
  "../Outputs",
  `catalogo-prioridades-10000-2026-09-22-${Date.now()}.tsv`,
);
const clean = (value) => String(value ?? "").replace(/[\t\r\n]/g, " ");
await writeFile(
  output,
  [
    "rank\ttitle\twikidata_id\tcatalog_id\tlane\tsitelinks\tpageviews7d\tpageviews_window\tearliest_publication",
    ...result.games.map((g) =>
      [
        g.rank,
        g.title,
        g.qid,
        g.id,
        g.lane,
        g.signals.sitelinks,
        g.signals.pageviews7d,
        g.signals.pageviewsWindow?.join(" to "),
        g.signals.earliestPublicationDate,
      ]
        .map(clean)
        .join("\t"),
    ),
  ].join("\n"),
);
console.log(
  JSON.stringify({
    event: "complete",
    count: result.games.length,
    output,
    bytes: (await stat(output)).size,
    metrics: result.metrics,
  }),
);
