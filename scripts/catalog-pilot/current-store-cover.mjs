// Explicit review action: fetch the current Steam header when a legacy library
// asset is stale. Nothing is silently replaced; outputs a separate cover record.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
const [directory, qid] = process.argv.slice(2);
const report = JSON.parse(
  await readFile(resolve(directory, "results.json"), "utf8"),
);
const game = report.games.find((g) => g.qid === qid);
if (!game?.appid) throw new Error("Known Steam game required");
const requests = [];
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(16000) });
  const entry = { url, status: r.status };
  requests.push(entry);
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`HTTP ${r.status}`);
  }
  const parts = [];
  let size = 0;
  for await (const part of r.body) {
    size += part.length;
    if (size > 8_000_000) throw new Error("Response too large");
    parts.push(part);
  }
  entry.bytes = size;
  return Buffer.concat(parts);
}
const store = JSON.parse(
  (
    await get(
      `https://store.steampowered.com/api/appdetails?appids=${game.appid}&l=brazilian`,
    )
  ).toString(),
)[game.appid];
if (!store?.success) throw new Error("Missing Steam data");
const url = store.data.header_image;
const original = await get(url);
sharp.concurrency(1);
sharp.cache(false);
const decoder = sharp(original, { limitInputPixels: 24_000_000 });
const d = await decoder.metadata();
if (Math.min(d.width || 0, d.height || 0) < 200) throw new Error("Small image");
const bytes = await decoder
  .resize({ width: 720, height: 900, fit: "inside", withoutEnlargement: true })
  .webp({ quality: 82 })
  .toBuffer();
const file = `${qid}-current.webp`;
const result = {
  at: new Date().toISOString(),
  requests,
  cover: {
    url,
    source: `https://store.steampowered.com/app/${game.appid}/`,
    kind: "Arte atual da loja Steam",
    mode: "assisted-selection",
    method:
      "Revisão assistida rejeitou a arte antiga de biblioteca; header_image atual da loja coletado programaticamente",
    width: d.width,
    height: d.height,
    bytes: bytes.length,
    originalBytes: original.length,
    file,
  },
};
await writeFile(resolve(directory, file), bytes, { flag: "wx" });
await writeFile(
  resolve(directory, `${qid}-current.cover.json`),
  JSON.stringify(result, null, 2),
  { flag: "wx" },
);
console.log(JSON.stringify(result));
