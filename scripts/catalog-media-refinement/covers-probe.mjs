// Isolated source experiment. Never updates the approved catalog or the app database.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import sharp from "sharp";
import { values, clean, meta, attributes } from "../catalog-pilot/model.mjs";
import {
  sourceUrl,
  privateAddress,
  compatibleTitle,
  officialPageMatches,
  wikipediaArticleMatches,
} from "../catalog-mvp/policy.mjs";
const dir = resolve(".local/catalog-media-refinement/covers");
await mkdir(dir, { recursive: true });
sharp.concurrency(1);
sharp.cache(false);
const stats = {
  requests: 0,
  bytes: 0,
  cacheHits: 0,
  start: new Date().toISOString(),
};
const last = new Map();
async function get(raw, cap = 4_000_000, depth = 0) {
  const u = sourceUrl(raw),
    key = createHash("sha256").update(u.href).digest("hex");
  try {
    const bytes = await readFile(resolve(dir, key + ".bin"));
    stats.cacheHits++;
    return { bytes, url: u.href };
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (stats.requests >= 70) throw Error("request budget reached");
  const ips = await lookup(u.hostname, { all: true });
  if (!ips.length || ips.some((a) => privateAddress(a.address)))
    throw Error("private address");
  await new Promise((r) =>
    setTimeout(r, Math.max(0, (last.get(u.hostname) || 0) + 1400 - Date.now())),
  );
  last.set(u.hostname, Date.now());
  stats.requests++;
  const r = await fetch(u, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: {
      "User-Agent": "ClubeCatalogResearch/1.0 (bounded local media experiment)",
    },
  });
  if ([301, 302, 303, 307, 308].includes(r.status)) {
    await r.body?.cancel();
    if (depth >= 3) throw Error("redirect limit");
    return get(new URL(r.headers.get("location"), u).href, cap, depth + 1);
  }
  if (!r.ok) {
    await r.body?.cancel();
    if ([429, 503].includes(r.status))
      throw Error(`STOP source cooldown HTTP ${r.status}`);
    throw Error(`HTTP ${r.status}`);
  }
  const chunks = [];
  let n = 0;
  for await (const c of r.body) {
    n += c.length;
    stats.bytes += c.length;
    if (n > cap) throw Error("response cap");
    chunks.push(c);
  }
  const bytes = Buffer.concat(chunks);
  await writeFile(resolve(dir, key + ".bin"), bytes);
  return { bytes, url: u.href };
}
async function image(game, url, source, kind) {
  try {
    const r = await get(url, 6_000_000),
      d = sharp(r.bytes, { limitInputPixels: 24_000_000 }),
      m = await d.metadata();
    const file = `${game.qid}-${kind}.webp`;
    await d
      .resize({
        width: 600,
        height: 900,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toFile(resolve(dir, file));
    return {
      url: r.url,
      source,
      kind,
      width: m.width,
      height: m.height,
      portrait: m.height > m.width * 1.15,
      file,
    };
  } catch (e) {
    if (e.message.startsWith("STOP")) throw e;
    return { url, source, kind, error: e.message };
  }
}
const snapshot = JSON.parse(await readFile(".local/catalog-mvp/catalog.json"));
const qids = [
  "Q105688771",
  "Q64577191",
  "Q28234671",
  "Q17006956",
  "Q18345138",
  "Q115641620",
  "Q64826862",
  "Q29300592",
  "Q846051",
  "Q1153708",
  "Q17154554",
  "Q96240949",
];
const steamIds = [];
for (const qid of qids) {
  const e = JSON.parse(
    await readFile(`.local/catalog-mvp/cache/entities/${qid}.json`),
  );
  const ids = [...new Set(values(e, "P1733"))];
  if (ids.length === 1) steamIds.push(Number(ids[0]));
}
// Observed public StoreBrowse endpoint, not a promised third-party API contract.
const manifestUrl =
  "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" +
  encodeURIComponent(
    JSON.stringify({
      ids: steamIds.map((appid) => ({ appid })),
      context: { language: "english", country_code: "US" },
      data_request: { include_assets: true },
    }),
  );
const manifest =
  JSON.parse((await get(manifestUrl)).bytes).response?.store_items || [];
const results = [];
for (const qid of qids) {
  const game = snapshot.games.find((g) => g.qid === qid);
  if (!game) throw Error("sample identity missing");
  const entity = JSON.parse(
    await readFile(`.local/catalog-mvp/cache/entities/${qid}.json`),
  );
  const row = {
    qid,
    title: game.title,
    before: game.provenance.cover,
    images: [],
    notes: [],
  };
  results.push(row);
  try {
    // This supplemental page was found during assisted research, not discovered by the baseline.
    if (qid === "Q105688771") {
      const r = await get("https://legends.arceus.pokemon.com/en-us/shop/"),
        html = r.bytes.toString();
      const base = /<base\b[^>]*>/i.exec(html)?.[0];
      const origin = base ? new URL(attributes(base).href, r.url).href : r.url;
      row.supplementDiscovery =
        "Shop page found by assisted source research; image extraction automatic";
      for (const tag of [...html.matchAll(/<img\b[^>]*>/gi)]) {
        const a = attributes(tag[0]);
        if (a.src && /buy-(retail|digital)\./.test(a.src))
          row.images.push(
            await image(
              game,
              new URL(a.src, origin).href,
              r.url,
              "pokemon-" + (/retail/.test(a.src) ? "retail" : "digital"),
            ),
          );
      }
    }
    const nintendo = values(entity, "P12418");
    if (nintendo.length === 1) {
      const r = await get(
          `https://www.nintendo.com/en-gb/Games/-${nintendo[0]}.html`,
        ),
        html = r.bytes.toString();
      const titles = [
        meta(html, "og:title"),
        /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1],
      ].map((t) => clean(t).replaceAll("&eacute;", "é"));
      row.official = { url: r.url, titles };
      if (!titles.some((t) => officialPageMatches(game.title, t, game.aliases)))
        throw Error("official identity mismatch");
      const urls = [
        ...new Set(
          [...html.matchAll(/(?:src|data-src|href)=["']([^"']+)["']/gi)]
            .map((m) => clean(m[1]))
            .filter(
              (x) =>
                /\.(png|jpe?g|webp)(?:\?|$)/i.test(x) &&
                /packshot|H2x1|PS_NSwitch|SQ_NSwitch|boxart|pack_?shot/i.test(
                  x,
                ),
            ),
        ),
      ];
      row.packshotCandidates = urls;
      for (const url of urls
        .filter((x) => /packshot|PS_NSwitch|boxart|pack_?shot/i.test(x))
        .slice(0, 2))
        row.images.push(
          await image(
            game,
            new URL(url, r.url).href,
            r.url,
            "nintendo-" + row.images.length,
          ),
        );
    }
    const appids = [...new Set(values(entity, "P1733"))];
    if (appids.length === 1) {
      const id = appids[0],
        source = `https://store.steampowered.com/app/${id}/`,
        r = JSON.parse(
          (
            await get(
              `https://store.steampowered.com/api/appdetails?appids=${id}&l=english`,
            )
          ).bytes,
        )[id];
      if (
        !r?.success ||
        r.data.type !== "game" ||
        !compatibleTitle(game.title, r.data.name, game.aliases)
      )
        throw Error("steam identity mismatch");
      row.steam = { id, title: r.data.name };
      const current = manifest.find(
        (g) =>
          g.appid === Number(id) &&
          g.success === 1 &&
          compatibleTitle(game.title, g.name, game.aliases),
      );
      if (current?.assets) {
        row.steam.manifest = current.assets;
        for (const key of ["library_capsule_2x", "hero_capsule_2x"]) {
          const file = current.assets[key],
            format = current.assets.asset_url_format;
          if (file && format?.startsWith(`steam/apps/${id}/`))
            row.images.push(
              await image(
                game,
                "https://shared.fastly.steamstatic.com/store_item_assets/" +
                  format.replace("${FILENAME}", file),
                manifestUrl,
                "current-" + key,
              ),
            );
        }
      }
      for (const file of ["library_600x900.jpg", "library_600x900_2x.jpg"])
        row.images.push(
          await image(
            game,
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/${file}`,
            source,
            file.replace(".jpg", ""),
          ),
        );
    }
    // Compare the identity-linked article even when the baseline already has horizontal art.
    if (entity.sitelinks?.enwiki?.title) {
      const title = entity.sitelinks.enwiki.title;
      const r = JSON.parse(
        (
          await get(
            "https://en.wikipedia.org/w/api.php?" +
              new URLSearchParams({
                action: "query",
                format: "json",
                titles: title,
                redirects: "1",
                prop: "pageimages|pageprops",
                ppprop: "wikibase_item",
                piprop: "original|thumbnail",
                pithumbsize: "720",
                pilicense: "any",
              }),
          )
        ).bytes,
      );
      const p = Object.values(r.query?.pages || {})[0];
      if (!wikipediaArticleMatches(qid, p, r.query?.redirects))
        throw Error("wikipedia identity mismatch");
      const url = p.thumbnail?.source || p.original?.source;
      if (url)
        row.images.push(
          await image(
            game,
            url,
            `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replaceAll(" ", "_"))}`,
            "wikipedia",
          ),
        );
    }
  } catch (e) {
    row.notes.push(e.message);
    if (e.message.startsWith("STOP")) {
      await writeFile(
        resolve(dir, "results.json"),
        JSON.stringify({ stats, results }, null, 2),
      );
      throw e;
    }
  }
  await writeFile(
    resolve(dir, "results.json"),
    JSON.stringify({ stats, results }, null, 2),
  );
  console.log(
    JSON.stringify({
      title: row.title,
      candidates: row.images.map((i) => ({
        kind: i.kind,
        portrait: i.portrait,
        size: `${i.width}x${i.height}`,
        error: i.error,
      })),
      notes: row.notes,
    }),
  );
}
stats.end = new Date().toISOString();
await writeFile(
  resolve(dir, "results.json"),
  JSON.stringify({ stats, results }, null, 2),
);
console.log(JSON.stringify(stats));
