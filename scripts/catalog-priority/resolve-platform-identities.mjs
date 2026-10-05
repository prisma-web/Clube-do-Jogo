// Identity-only, bounded network pass. Never downloads media or mutates the catalog.
import { readFile, writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { selection } from "./platform-selection.mjs";
import { buildCoverage } from "./platform-queue.mjs";
import { admissibleIdentity } from "./identity-policy.mjs";
const dir = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
const output = resolve("scripts/catalog-priority/platform-identities.json");
const index = JSON.parse(await readFile(resolve(dir, "priority-index.json"), "utf8"));
const catalog = JSON.parse(await readFile(resolve(dir, "catalog.json"), "utf8"));
const report = buildCoverage(index, catalog);
const articleOverrides = {
  "Punch-Out!! (NES video game)": "Punch-Out!! (1987 video game)",
  "Super C": "Super Contra", "Final Fantasy III (1990 video game)": "Final Fantasy III",
  "Final Fantasy IV (1991 video game)": "Final Fantasy IV", "Trials of Mana (1995 video game)": "Trials of Mana",
  "Super Mario RPG (1996 video game)": "Super Mario RPG", "Super Punch-Out!! (1994 video game)": "Super Punch-Out!! (SNES video game)",
  "Blaster Master": "Blaster Master (video game)", "Gradius": "Gradius (video game)", "Ghosts 'n Goblins": "Ghosts 'n Goblins (video game)",
  "Pilotwings": "Pilotwings (video game)", "NBA Jam": "NBA Jam (1993 video game)", "Breath of Fire": "Breath of Fire (video game)",
  "Donkey Konga": "Donkey Konga (video game)", "Final Fantasy Crystal Chronicles": "Final Fantasy Crystal Chronicles (video game)",
  "Golden Sun": "Golden Sun (video game)", "Mega Man Zero": "Mega Man Zero (video game)",
  "Metal Gear Solid": "Metal Gear Solid (1998 video game)", "Valkyrie Profile": "Valkyrie Profile (video game)",
  "Marvel's Spider-Man": "Spider-Man (2018 video game)", "Project Gotham Racing": "Project Gotham Racing (video game)",
  "Shin Megami Tensei: Persona": "Revelations: Persona", "NFL 2K": "NFL 2K (video game)",
  "Sonic the Hedgehog 2 (1992 video game)": "Sonic the Hedgehog 2",
  "Castle of Illusion Starring Mickey Mouse (1990 video game)": "Castle of Illusion Starring Mickey Mouse (Sega Genesis video game)",
};
const requested = [...new Set(report.platforms.flatMap((p) => p.entries.filter((e) => !e.qid).map((e) => e.title)))];
let data = await readFile(output, "utf8").then(JSON.parse).catch((e) => { if (e.code === "ENOENT") return { schema: 1, version: selection.version, entries: [] }; throw e; });
for (const proof of data.entries) if (proof.verified && !admissibleIdentity(proof)) {
  proof.verified = false; proof.reason = "unsupported_or_series_identity";
}
const done = new Set(data.entries.map((r) => `${r.requestedTitle}|${r.lookupTitle || r.requestedTitle}`));
const pending = requested.filter((title) => !done.has(`${title}|${articleOverrides[title] || title}`));
let lastRequest = 0;
async function get(url) {
  await new Promise((r) => setTimeout(r, Math.max(0, 3500 - (Date.now() - lastRequest))));
  lastRequest = Date.now();
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000), headers: { "User-Agent": "ClubeDoJogo/0.1 (local catalog identity audit; no media)" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url.hostname}; stop, do not bypass Retry-After ${response.headers.get("retry-after") || ""}`);
  const chunks = []; let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 8_000_000) throw new Error("identity_response_too_large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  const result = JSON.parse(text); if (result.error) throw new Error(JSON.stringify(result.error)); return result;
}
for (let i = 0; i < pending.length; i += 40) {
  const batch = pending.slice(i, i + 40);
  const url = new URL("https://en.wikipedia.org/w/api.php");
  Object.entries({ action: "query", format: "json", prop: "pageprops", redirects: "1", titles: batch.map((t) => articleOverrides[t] || t).join("|") }).forEach(([k, v]) => url.searchParams.set(k, v));
  const result = await get(url);
  const redirects = new Map([...(result.query?.normalized || []), ...(result.query?.redirects || [])].map((r) => [r.from, r.to]));
  const pages = Object.values(result.query?.pages || {});
  const candidates = batch.map((title) => {
    const lookupTitle = articleOverrides[title] || title;
    let canonical = lookupTitle; const visited = new Set();
    while (redirects.has(canonical) && !visited.has(canonical)) { visited.add(canonical); canonical = redirects.get(canonical); }
    const page = pages.find((p) => p.title === canonical);
    return { requestedTitle: title, lookupTitle, article: canonical, qid: page?.pageprops?.wikibase_item,
      disambiguation: page?.pageprops?.disambiguation !== undefined,
      source: `https://en.wikipedia.org/wiki/${encodeURIComponent(canonical.replaceAll(" ", "_"))}` };
  });
  const ids = [...new Set(candidates.filter((c) => c.qid && !c.disambiguation).map((c) => c.qid))];
  let entities = {};
  if (ids.length) {
    const wd = new URL("https://www.wikidata.org/w/api.php");
    Object.entries({ action: "wbgetentities", format: "json", ids: ids.join("|"), props: "labels|claims", languages: "en", redirects: "yes" }).forEach(([k, v]) => wd.searchParams.set(k, v));
    entities = (await get(wd)).entities || {};
  }
  for (const candidate of candidates) {
    const entity = entities[candidate.qid];
    const platforms = (entity?.claims?.P400 || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
    const instanceOf = (entity?.claims?.P31 || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
    // Platform-bearing game/edition entities accepted; no franchise/series/disambiguation identity guessing.
    const valid = !candidate.disambiguation && entity?.id === candidate.qid && admissibleIdentity({ platforms, instanceOf });
    data.entries.push({ ...candidate, verified: valid, ...(valid ? { title: entity.labels?.en?.value || candidate.article,
      platforms, instanceOf } : { reason: candidate.disambiguation ? "disambiguation" : !candidate.qid ? "missing_article_identity" : "unsupported_game_identity", platforms, instanceOf }), checkedAt: new Date().toISOString() });
  }
  const tmp = `${output}.tmp`; await writeFile(tmp, JSON.stringify(data, null, 2) + "\n"); await rename(tmp, output);
  console.log(JSON.stringify({ processed: Math.min(i + 40, pending.length), total: pending.length, verified: data.entries.filter((e) => e.verified).length }));
}
