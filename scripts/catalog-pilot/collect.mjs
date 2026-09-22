// Bounded read-only pilot. Never accesses the product DB, keys, or an LLM CLI.
// node scripts/catalog-pilot/collect.mjs /absolute/new-output-directory
import { mkdir, readFile, writeFile, access, statfs } from "node:fs/promises";
import { resolve, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  values,
  clean,
  meta,
  videoIds,
  videoScore,
  releaseRows,
  qualifierIds,
} from "./model.mjs";
const seeds = JSON.parse(
  await readFile(new URL("./cohort-20.json", import.meta.url), "utf8"),
);
const out = process.argv[2];
if (!out || !isAbsolute(out))
  throw new Error("Absolute output directory required");
await mkdir(out, { recursive: true });
const space = await statfs(out);
if (space.bavail * space.bsize < 512_000_000)
  throw new Error("Less than 512 MB disk headroom");
const manifestHash = createHash("sha256")
  .update(JSON.stringify(seeds))
  .digest("hex");
const reportPath = resolve(out, "results.json");
let report;
try {
  report = JSON.parse(await readFile(reportPath, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
if (report?.manifestHash && report.manifestHash !== manifestHash)
  throw new Error("Different manifest; use a new directory");
if (report?.complete)
  throw new Error(
    "Completed collection is immutable; use renderer or a new directory",
  );
report ||= {
  schema: 2,
  at: new Date().toISOString(),
  manifestHash,
  seedCount: seeds.length,
  games: [],
  requests: [],
  complete: false,
  externalLlmCalls: 0,
  method:
    "IDs e seleção do lote assistidos; Wikidata e Steam programáticos; fontes oficiais indicadas ou descobertas via P856; trailers candidatos extraídos automaticamente e filtrados por título. Revisão assistida posterior separada.",
};
sharp.concurrency(1);
sharp.cache(false);
let lastRequest = 0;
async function get(url, limit = 4_000_000) {
  if (!/^https?:\/\//.test(url)) throw new Error("Only HTTP(S) sources");
  const wait = 200 - (Date.now() - lastRequest);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
  const entry = { url, at: new Date().toISOString() };
  report.requests.push(entry);
  const started = Date.now();
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(16000),
      headers: {
        "User-Agent":
          "ClubeCatalogPilot/2.0 (private research; sequential bounded requests)",
      },
    });
    entry.status = r.status;
    entry.finalUrl = r.url;
    if (!r.ok) {
      await r.body?.cancel();
      throw new Error(`HTTP ${r.status}`);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > limit) throw new Error(`Body exceeds ${limit} bytes`);
      chunks.push(chunk);
    }
    entry.bytes = size;
    return { bytes: Buffer.concat(chunks), url: r.url };
  } catch (e) {
    entry.error = e.message;
    throw e;
  } finally {
    entry.elapsedMs = Date.now() - started;
  }
}
const json = async (url) => JSON.parse((await get(url)).bytes.toString());
const api = (ids, props = "claims|labels") =>
  "https://www.wikidata.org/w/api.php?" +
  new URLSearchParams({
    action: "wbgetentities",
    format: "json",
    ids: ids.join("|"),
    props,
    languages: "pt|en|mul",
    maxlag: "5",
  });
const entityPath = resolve(out, "entities.json");
let entities, labels;
try {
  ({ entities, labels } = JSON.parse(await readFile(entityPath, "utf8")));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
  entities = {};
  // Rich claims can exceed several MB; bound each batch instead of increasing memory limits.
  for (let i = 0; i < seeds.length; i += 5) {
    const response = await json(api(seeds.slice(i, i + 5).map((s) => s.qid)));
    if (!response.entities) throw new Error(JSON.stringify(response));
    Object.assign(entities, response.entities);
  }
  const ids = [
    ...new Set(
      Object.values(entities)
        .flatMap((e) => [
          ...["P400", "P136", "P178"].flatMap((p) =>
            values(e, p).map((v) => v.id),
          ),
          ...qualifierIds(e),
        ])
        .filter(Boolean),
    ),
  ];
  labels = {};
  for (let i = 0; i < ids.length; i += 50) {
    const response = await json(api(ids.slice(i, i + 50), "labels"));
    if (!response.entities) throw new Error(JSON.stringify(response));
    Object.assign(labels, response.entities);
  }
  await writeFile(entityPath, JSON.stringify({ entities, labels }));
}
const label = (id) =>
  labels[id]?.labels?.pt?.value ||
  labels[id]?.labels?.en?.value ||
  labels[id]?.labels?.mul?.value ||
  id;
for (const seed of seeds) {
  if (report.games.some((g) => g.qid === seed.qid)) continue;
  const start = report.requests.length,
    e = entities[seed.qid];
  const g = {
    ...seed,
    platforms: values(e, "P400").map((v) => label(v.id)),
    genres: values(e, "P136").map((v) => label(v.id)),
    developers: values(e, "P178").map((v) => label(v.id)),
    releases: releaseRows(e, label),
    errors: [],
    coverCandidates: [],
    videoCandidates: [],
    pipeline: { cover: "pending", synopsis: "pending", trailer: "pending" },
  };
  const appids = [...new Set(values(e, "P1733"))];
  if (appids.length === 1) {
    g.appid = appids[0];
    try {
      const store = (
        await json(
          `https://store.steampowered.com/api/appdetails?appids=${g.appid}&l=brazilian`,
        )
      )[g.appid];
      if (!store?.success || store.data.type !== "game")
        throw new Error("Missing game store data");
      g.storeName = store.data.name;
      g.storeRelease = store.data.release_date;
      const source = `https://store.steampowered.com/app/${g.appid}/`;
      g.synopsis = {
        text: clean(store.data.short_description),
        source,
        method:
          "Descrição curta da Steam, sem reescrita; idioma solicitado pt-BR",
        mode: "automatic",
      };
      g.coverCandidates = [
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_600x900_2x.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_600x900.jpg`,
        store.data.header_image,
      ]
        .filter(Boolean)
        .map((url, i) => ({
          url,
          source,
          kind: i < 2 ? "Arte de biblioteca Steam" : "Arte horizontal Steam",
          mode: "automatic",
          method: "Steam AppID obtido do Wikidata",
        }));
    } catch (e) {
      g.errors.push(`Steam: ${e.message}`);
    }
  } else if (appids.length > 1)
    g.errors.push("Múltiplos Steam IDs: não escolher automaticamente");
  const rawSites = values(e, "P856")
    .filter((s) => typeof s === "string")
    .map((s) => s.replace(/^http:/, "https:"));
  const official =
    seed.official ||
    rawSites.find((s) => !s.includes(".co.jp") && !s.includes("/jp/")) ||
    rawSites[0];
  g.official = official;
  g.officialMode = seed.official ? "assisted-source" : "wikidata-source";
  const candidateIds = values(e, "P1651")
    .filter((s) => /^[\w-]{11}$/.test(s))
    .map((id) => ({
      id,
      source: `https://www.wikidata.org/wiki/${seed.qid}`,
      discovery: "Wikidata P1651",
    }));
  if (official)
    try {
      const result = await get(official);
      const h = result.bytes.toString();
      g.officialFinalUrl = result.url;
      // Save only small extracted facts, never full pages or press-kit archives.
      const image = meta(h, "og:image");
      if (image)
        g.coverCandidates.push({
          url: new URL(clean(image), result.url).href,
          source: result.url,
          kind: "Arte oficial da página",
          mode: seed.official ? "assisted-source" : "automatic",
          method: seed.official
            ? "Fonte indicada assistidamente; extração OG automática"
            : "Site P856 do Wikidata; extração OG automática",
        });
      if (!g.synopsis?.text)
        g.synopsis = {
          text: clean(meta(h, "og:description") || meta(h, "description")),
          source: result.url,
          mode: seed.official ? "assisted-source" : "automatic",
          method:
            "Resumo da página oficial; pode ser institucional ou estar em outro idioma",
        };
      candidateIds.push(
        ...videoIds(h).map((id) => ({
          id,
          source: result.url,
          discovery: "Link extraído da página oficial",
        })),
      );
    } catch (e) {
      g.errors.push(`Site oficial: ${e.message}`);
    }
  for (const candidate of g.coverCandidates.slice(0, 4))
    try {
      const result = await get(candidate.url, 8_000_000);
      const decoder = sharp(result.bytes, { limitInputPixels: 24_000_000 });
      const dimensions = await decoder.metadata();
      if (Math.min(dimensions.width || 0, dimensions.height || 0) < 200)
        throw new Error("Image too small");
      const bytes = await decoder
        .rotate()
        .resize({
          width: 720,
          height: 900,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer();
      const file = `${seed.qid}.webp`;
      await writeFile(resolve(out, file), bytes);
      g.cover = {
        ...candidate,
        width: dimensions.width,
        height: dimensions.height,
        bytes: bytes.length,
        originalBytes: result.bytes.length,
        file,
        visualReview: "pending",
      };
      g.pipeline.cover = candidate.mode;
      break;
    } catch (e) {
      g.errors.push(`Imagem: ${candidate.url}: ${e.message}`);
    }
  if (g.synopsis?.text) g.pipeline.synopsis = g.synopsis.mode;
  const unique = [...new Map(candidateIds.map((c) => [c.id, c])).values()];
  g.videoCandidateCount = unique.length;
  // At most four oEmbed probes per game; leave hard cases for explicit review.
  for (const candidate of unique.slice(0, 4))
    try {
      const url = `https://www.youtube.com/watch?v=${candidate.id}`;
      const data = await json(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      );
      const scored = videoScore(data.title, seed);
      g.videoCandidates.push({
        ...candidate,
        url,
        title: data.title,
        channel: data.author_name,
        channelUrl: data.author_url,
        ...scored,
        oembed: true,
        playbackTested: false,
        review: "pending",
      });
    } catch (e) {
      g.videoCandidates.push({ ...candidate, error: e.message, score: 0 });
    }
  const ranked = g.videoCandidates
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  if (ranked.length) {
    g.trailer = ranked[0];
    g.pipeline.trailer = "automatic-candidate";
  }
  g.requestCount = report.requests.length - start;
  report.games.push(g);
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      name: g.name,
      cover: !!g.cover,
      mode: g.pipeline.cover,
      trailer: g.trailer?.title,
      candidates: g.videoCandidateCount,
      errors: g.errors,
    }),
  );
}
report.complete = true;
report.finishedAt = new Date().toISOString();
report.metrics = {
  requests: report.requests.length,
  downloadBytes: report.requests.reduce((s, r) => s + (r.bytes || 0), 0),
  imageBytes: report.games.reduce((s, g) => s + (g.cover?.bytes || 0), 0),
  durationMs: Date.parse(report.finishedAt) - Date.parse(report.at),
};
await writeFile(reportPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.metrics));
