// Explicit editorial exceptions found in this 20-game experiment, not generic automation.
// Preserves original data; only writes new media and refinements.json.
import { readFile, writeFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { clean, meta, videoIds, videoScore } from "./model.mjs";
const out = process.argv[2];
if (!out) throw new Error("Collection directory required");
const destination = resolve(out, "refinements.json");
try {
  await access(destination);
  throw new Error("Refinements already exist");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const base = JSON.parse(await readFile(resolve(out, "results.json"), "utf8"));
const data = {
  at: new Date().toISOString(),
  games: {},
  requests: [],
  method:
    "Assisted choice of Nintendo edition and synopsis extraction rules, applied programmatically.",
};
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(16000) });
  const entry = { url, status: r.status };
  data.requests.push(entry);
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`HTTP ${r.status}`);
  }
  const parts = [];
  let size = 0;
  for await (const part of r.body) {
    size += part.length;
    if (size > 8_000_000) throw new Error("Size limit exceeded");
    parts.push(part);
  }
  entry.bytes = size;
  return { bytes: Buffer.concat(parts), url: r.url };
}
const g = base.games.find((g) => g.qid === "Q17185964");
// P12418 has both Wii U and Switch IDs. Explicitly select the confirmed Switch page.
const page = await get(
  "https://www.nintendo.com/en-gb/Games/Nintendo-Switch-games/The-Legend-of-Zelda-Breath-of-the-Wild-1173609.html",
);
const html = page.bytes.toString();
const url = new URL(meta(html, "og:image"), page.url).href;
const image = (await get(url)).bytes;
sharp.concurrency(1);
sharp.cache(false);
const decoder = sharp(image, { limitInputPixels: 24_000_000 });
const d = await decoder.metadata();
const compressed = await decoder
  .resize({ width: 720, height: 900, fit: "inside", withoutEnlargement: true })
  .webp({ quality: 82 })
  .toBuffer();
const file = `${g.qid}-refined.webp`;
await writeFile(resolve(out, file), compressed, { flag: "wx" });
const patch = {
  cover: {
    url,
    source: page.url,
    kind: "Arte oficial da página",
    mode: "assisted-selection",
    method:
      "Dois IDs Nintendo: página da versão Switch escolhida assistidamente; imagem OG extraída automaticamente",
    width: d.width,
    height: d.height,
    bytes: compressed.length,
    originalBytes: image.length,
    file,
  },
  synopsis: {
    text: clean(meta(html, "og:description") || meta(html, "description")),
    source: page.url,
    mode: "assisted-source",
    method: "Resumo extraído automaticamente da página da edição selecionada",
  },
  videoCandidates: [],
};
for (const id of videoIds(html).slice(0, 4))
  try {
    const url = `https://www.youtube.com/watch?v=${id}`;
    const d = JSON.parse(
      (
        await get(
          "https://www.youtube.com/oembed?" +
            new URLSearchParams({ url, format: "json" }),
        )
      ).bytes.toString(),
    );
    patch.videoCandidates.push({
      id,
      url,
      title: d.title,
      channel: d.author_name,
      channelUrl: d.author_url,
      source: page.url,
      discovery: "Página Nintendo escolhida assistidamente",
      ...videoScore(d.title, g),
      oembed: true,
      playbackTested: false,
    });
  } catch (e) {
    patch.videoCandidates.push({ id, error: e.message, score: 0 });
  }
const ranked = patch.videoCandidates
  .filter((v) => v.score > 0)
  .sort((a, b) => b.score - a.score);
if (ranked.length) {
  patch.trailer = ranked[0];
  patch.trailerMode = "assisted-source";
}
data.games[g.qid] = patch;
// The short Steam description advertises an update, not the game. Keep an exact
// excerpt from about_the_game, selecting its narrative paragraph without paraphrase.
const steam = JSON.parse(
  (
    await get(
      "https://store.steampowered.com/api/appdetails?appids=620&l=brazilian",
    )
  ).bytes.toString(),
)["620"].data;
const paragraphs = steam.about_the_game
  .split(/(?:<br\s*\/?>\s*){2,}/i)
  .map(clean)
  .filter(Boolean);
const story = paragraphs.find((p) => p.startsWith("A parte para um jogador"));
if (story)
  data.games.Q279446 = {
    synopsis: {
      text: story,
      source: "https://store.steampowered.com/app/620/",
      mode: "assisted-selection",
      method:
        "Trecho literal de about_the_game selecionado por regra assistida; short_description anunciava uma atualização",
    },
  };
const bloodborne = base.games.find((g) => g.qid === "Q17154554");
const lead = bloodborne.synopsis.text.split(" -Um aterrorizante mundo novo")[0];
if (lead !== bloodborne.synopsis.text)
  data.games.Q17154554 = {
    synopsis: {
      ...bloodborne.synopsis,
      text: lead,
      mode: "assisted-selection",
      method:
        "Introdução literal preservada; lista de recursos e citações de reviews removidas por regra assistida",
    },
  };
await writeFile(destination, JSON.stringify(data, null, 2), { flag: "wx" });
console.log(
  JSON.stringify({
    games: Object.keys(data.games),
    requests: data.requests.length,
    trailer: patch.trailer?.title,
  }),
);
