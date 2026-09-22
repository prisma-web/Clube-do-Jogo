// Second bounded pass; preserves initial measurements in results.json.
// Nintendo fallback is derived from P12418. Other exceptions are explicitly assisted.
// node scripts/catalog-pilot/supplement.mjs /absolute/collection
import { readFile, writeFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { values, meta, clean, videoIds, videoScore } from "./model.mjs";
const out = process.argv[2];
if (!out) throw new Error("Collection directory required");
const report = JSON.parse(await readFile(resolve(out, "results.json"), "utf8"));
const { entities } = JSON.parse(
  await readFile(resolve(out, "entities.json"), "utf8"),
);
const destination = resolve(out, "supplement.json");
try {
  await access(destination);
  throw new Error("Supplement exists; preserve it");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const supplement = {
  at: new Date().toISOString(),
  games: {},
  requests: [],
  notes:
    "Nintendo P12418 fallback programmatic. Fortnite PlayStation page, Stardew article and Outer Wilds video discovered assistively.",
};
sharp.concurrency(1);
sharp.cache(false);
async function get(url, limit = 4_000_000) {
  const entry = { url, at: new Date().toISOString() };
  supplement.requests.push(entry);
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
    const parts = [];
    let size = 0;
    for await (const part of r.body) {
      size += part.length;
      if (size > limit) throw new Error("Response size limit exceeded");
      parts.push(part);
    }
    entry.bytes = size;
    return { bytes: Buffer.concat(parts), url: r.url };
  } catch (e) {
    entry.error = e.message;
    throw e;
  }
}
for (const g of report.games) {
  const nintendo = values(entities[g.qid], "P12418");
  let page, mode;
  if (!g.cover && nintendo.length === 1) {
    page = `https://www.nintendo.com/en-gb/Games/-${nintendo[0]}.html`;
    mode = "automatic";
  }
  if (g.qid === "Q349375") {
    page = "https://www.playstation.com/pt-br/games/fortnite/";
    mode = "assisted-source";
  }
  if (g.qid === "Q23013817") {
    page = "https://www.stardewvalley.net/release-date-and-trailer/";
    mode = "assisted-source";
  }
  if (!page && g.qid !== "Q19631660") continue;
  const patch = { errors: [], videoCandidates: [] };
  const candidates = [];
  if (g.qid === "Q19631660")
    candidates.push({
      id: "ZKJUMMCJvGM",
      source: "https://www.youtube.com/watch?v=ZKJUMMCJvGM",
      discovery: "Pesquisa assistida no canal Annapurna Interactive",
    });
  if (page)
    try {
      const result = await get(page);
      const h = result.bytes.toString();
      patch.source = {
        url: result.url,
        mode,
        reason:
          mode === "automatic"
            ? "Nintendo eShop Europe ID (P12418)"
            : "Fonte alternativa indicada durante a revisão",
      };
      if (!g.synopsis?.text) {
        patch.synopsis = {
          text: clean(meta(h, "og:description") || meta(h, "description")),
          source: result.url,
          mode,
          method:
            "Resumo da página oficial; extração automática, sem tradução ou reescrita",
        };
      }
      if (!g.cover) {
        const raw = meta(h, "og:image");
        if (!raw) throw new Error("No OG image");
        const url = new URL(clean(raw), result.url).href;
        const original = (await get(url, 8_000_000)).bytes;
        const pipeline = sharp(original, { limitInputPixels: 24_000_000 });
        const d = await pipeline.metadata();
        if (Math.min(d.width || 0, d.height || 0) < 200)
          throw new Error("Image too small");
        const bytes = await pipeline
          .rotate()
          .resize({
            width: 720,
            height: 900,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer();
        const file = `${g.qid}-fallback.webp`;
        await writeFile(resolve(out, file), bytes, { flag: "wx" });
        patch.cover = {
          url,
          source: result.url,
          kind: "Arte oficial da página",
          mode,
          method:
            mode === "automatic"
              ? "Página Nintendo resolvida pelo ID P12418; extração OG automática"
              : "Página alternativa indicada assistidamente; extração OG automática",
          width: d.width,
          height: d.height,
          bytes: bytes.length,
          originalBytes: original.length,
          file,
        };
      }
      candidates.push(
        ...videoIds(h).map((id) => ({
          id,
          source: result.url,
          discovery:
            mode === "automatic"
              ? "Nintendo P12418 → vídeo da página"
              : "Vídeo extraído de uma página indicada assistidamente",
        })),
      );
    } catch (e) {
      patch.errors.push(e.message);
    }
  if (!g.trailer)
    for (const c of candidates.slice(0, 4))
      try {
        const url = `https://www.youtube.com/watch?v=${c.id}`;
        const d = JSON.parse(
          (
            await get(
              "https://www.youtube.com/oembed?" +
                new URLSearchParams({ url, format: "json" }),
            )
          ).bytes.toString(),
        );
        patch.videoCandidates.push({
          ...c,
          url,
          title: d.title,
          channel: d.author_name,
          channelUrl: d.author_url,
          ...videoScore(d.title, g),
          oembed: true,
          playbackTested: false,
        });
      } catch (e) {
        patch.videoCandidates.push({ ...c, error: e.message, score: 0 });
      }
  const ranked = patch.videoCandidates
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  if (ranked.length) {
    patch.trailer = ranked[0];
    patch.trailerMode =
      mode === "automatic" ? "automatic-fallback" : "assisted-source";
  }
  supplement.games[g.qid] = patch;
  console.log(
    JSON.stringify({
      name: g.name,
      cover: !!patch.cover,
      trailer: patch.trailer?.title,
      errors: patch.errors,
    }),
  );
}
supplement.finishedAt = new Date().toISOString();
await writeFile(destination, JSON.stringify(supplement, null, 2), {
  flag: "wx",
});
console.log(
  JSON.stringify({
    requests: supplement.requests.length,
    downloadBytes: supplement.requests.reduce((s, r) => s + (r.bytes || 0), 0),
  }),
);
