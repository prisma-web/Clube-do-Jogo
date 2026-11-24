// Sidecar review workflow: never writes catalog.json or publishes media.
import { readFile, writeFile, mkdir, rename, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { portrait, trailerScore } from "./media.mjs";
import { toStoredPath } from "./paths.mjs";
import { sourceSynopsisText } from "./synopses.mjs";

export const REVIEW_SCHEMA = 1;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const statuses = new Set(["proposed", "approved", "incomplete", "dismissed"]);
const digest = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");

/** `description` is the collected original synopsis (equal to the legacy field before the bilingual
 * migration), so approving or editing a pt-BR rewrite never makes a media review stale. */
/**
 * Year as the reviewer saw it. A year later derived from the release rows that were already
 * part of the record (`provenance.releaseYearDerived`, written by the year policy) is not a
 * content change: the media review of that game stays valid.
 */
export const reviewedYear = (game) => {
  const derived = game.provenance?.releaseYearDerived;
  return derived && derived.year === game.release_year ? derived.previous ?? null : game.release_year;
};
export function reviewSnapshot(game) {
  return {
    id: game.id, qid: game.qid, title: game.title, aliases: game.aliases || [],
    platforms: game.platforms || [], releaseYear: reviewedYear(game),
    description: sourceSynopsisText(game), cover: game.image_url || null,
    gallery: game.screenshot_urls || [], trailer: game.trailer_url || null,
    identityIssues: (game.issues || []).filter((issue) => /identity|edition|ambig|mismatch/i.test(String(issue))),
    provenance: {
      cover: game.provenance?.cover || null,
      gallery: game.provenance?.gallery || null,
      trailer: game.provenance?.trailer || null,
    },
  };
}
export const reviewFingerprint = (game) => digest(reviewSnapshot(game));

export function auditGame(game) {
  const reasons = [], cover = game.provenance?.cover, trailer = game.provenance?.trailer;
  if (!game.image_url) reasons.push("missing_cover");
  else if (!cover?.width || !cover?.height) reasons.push("cover_dimensions_unknown");
  else {
    if (!portrait(cover)) reasons.push("nonportrait_cover");
    if (cover.width < 240 || cover.height < 320) reasons.push("low_resolution_cover");
  }
  const galleryCount = new Set(game.screenshot_urls || []).size;
  if (galleryCount < 5) reasons.push("gallery_below_five");
  if (galleryCount !== (game.screenshot_urls || []).length) reasons.push("duplicate_gallery_urls");
  if (!game.trailer_url) reasons.push("missing_trailer");
  else {
    if (!trailer?.title || !(trailer?.discoverySource || trailer?.source)) reasons.push("trailer_evidence_incomplete");
    if (trailer?.title && !trailerScore({ title: trailer.title, author_name: trailer.channel || "" }, game, trailer))
      reasons.push("trailer_identity_review");
    // Embedding availability is a technical check, not an LLM task by itself.
    if (!trailer?.playbackTested) reasons.push("trailer_playback_unverified");
  }
  if (!game.description?.trim()) reasons.push("missing_synopsis");
  if (!game.platforms?.length) reasons.push("missing_platforms");
  if ((game.issues || []).some((issue) => /identity|edition|ambig|mismatch/i.test(String(issue))))
    reasons.push("identity_or_edition_issue");
  const substantive = reasons.filter((reason) => reason !== "trailer_playback_unverified");
  const attempted = Boolean(game.provenance?.mediaRefinement?.at || game.provenance?.mediaRefinement?.version);
  return {
    id: game.id, qid: game.qid, title: game.title, fingerprint: reviewFingerprint(game),
    revision: game.revision || 0, readiness: game.readiness, reasons, galleryCount,
    suggestedStage: substantive.length ? (attempted ? "Refino LLM" : "Refino automático") : "Verificação técnica",
    llmExecuted: false,
  };
}

function publicHttps(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".") &&
      !/(^|\.)(igdb\.com|rawg\.io)$/.test(u.hostname) &&
      !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) &&
      !u.hostname.endsWith(".local") && !u.hostname.includes(":");
  } catch { return false; }
}

function validateCandidate(candidate, type, allowUnknownTitle = false) {
  if (!candidate || typeof candidate !== "object" || !publicHttps(candidate.url) || !publicHttps(candidate.source))
    throw new Error(`invalid_${type}_candidate`);
  if (typeof candidate.note !== "string" || !candidate.note.trim()) throw new Error(`missing_${type}_rationale`);
  if (type === "trailer" && (typeof candidate.title !== "string" || (!allowUnknownTitle && !candidate.title.trim())))
    throw new Error("missing_trailer_title");
}

export function validateDecision(decision, game) {
  if (!game || decision.gameId !== game.id || decision.fingerprint !== reviewFingerprint(game))
    throw new Error(`stale_or_unknown_game:${decision.gameId}`);
  if (!statuses.has(decision.status)) throw new Error("invalid_review_status");
  if (!decision.note?.trim()) throw new Error("review_note_required");
  const reviewer = decision.reviewer;
  if (!reviewer || !["human", "llm"].includes(reviewer.kind) || !reviewer.name?.trim())
    throw new Error("reviewer_required");
  if (reviewer.kind === "llm" && (!reviewer.model?.trim() || !reviewer.effort?.trim() || !reviewer.executionId?.trim()))
    throw new Error("llm_execution_metadata_required");
  if (!Array.isArray(decision.evidence) || !decision.evidence.length || decision.evidence.some((e) =>
    !e || !["source", "visual", "playback"].includes(e.kind) || !e.source?.trim() || !e.note?.trim()))
    throw new Error("review_evidence_required");
  if (decision.visualInspected === true && !decision.evidence.some((e) => e.kind === "visual"))
    throw new Error("visual_evidence_required");
  const proposals = decision.proposals || {};
  if (Object.keys(proposals).some((key) => !["cover", "gallery", "galleryMode", "trailer"].includes(key)))
    throw new Error("unsupported_proposal_field");
  if (proposals.galleryMode && !["append", "replace"].includes(proposals.galleryMode)) throw new Error("invalid_gallery_mode");
  if (proposals.cover) validateCandidate(proposals.cover, "cover");
  // A proposed URL can be discovered before its title is known. The applicator
  // must still fetch the actual oEmbed title and validate game/edition identity.
  if (proposals.trailer) validateCandidate(proposals.trailer, "trailer", decision.status === "proposed");
  if (proposals.gallery) {
    if (!Array.isArray(proposals.gallery) || proposals.gallery.length > 5 ||
        new Set(proposals.gallery.map((c) => c.url)).size !== proposals.gallery.length)
      throw new Error("invalid_gallery_proposal");
    for (const candidate of proposals.gallery) validateCandidate(candidate, "gallery");
  }
  if (proposals.galleryMode === "replace") {
    if (decision.status !== "approved" || decision.visualInspected !== true || !proposals.gallery?.length)
      throw new Error("gallery_replacement_requires_visual_approval");
    for (const candidate of proposals.gallery) if (!decision.evidence.some((e) => e.kind === "visual" && [candidate.url, candidate.source].includes(e.source)))
      throw new Error("gallery_replacement_requires_candidate_visual_evidence");
  }
  if (decision.status === "dismissed" && Object.keys(proposals).length) throw new Error("dismissal_cannot_propose_media");
  return { ...decision, proposals, llmExecuted: reviewer.kind === "llm", applied: false };
}

async function atomicJson(path, data) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(data, null, 2));
  await rename(temp, path);
}

export async function readReviewRecords(dir) {
  const entries = await readdir(dir).catch((e) => { if (e.code === "ENOENT") return []; throw e; });
  const result = [];
  for (const file of entries.filter((name) => /^decisions-.*\.json$/.test(name)).sort()) {
    const batch = JSON.parse(await readFile(join(dir, file), "utf8"));
    result.push(...batch.decisions);
  }
  return result;
}

export function selectReviewGames(catalog, { limit = 1500, populated = false, targetMediaVersion = 0, ids } = {}) {
  return catalog.games.filter((g) => (!populated || Boolean(g.image_url || g.description?.trim())) &&
    (!targetMediaVersion || Number(g.provenance?.mediaRefinement?.version || 0) >= targetMediaVersion))
    .slice(0, limit).filter((g) => !ids || ids.includes(g.id));
}

export const hasVisualReview = (decision) => decision?.visualInspected === true &&
  decision.evidence?.some((entry) => entry.kind === "visual" && entry.source?.trim() && entry.note?.trim()) === true;

export function pendingReviewGames(games, past, { all = false, retryIncomplete = false, forceReview = false, requireVisual = false } = {}) {
  const latest = new Map(past.map((d) => [d.gameId, d]));
  return games.filter((g) => {
    const item = auditGame(g), decision = latest.get(g.id);
    const applied = g.provenance?.llmRefinement;
    const matchesApplied = decision && applied?.inputFingerprint === decision.fingerprint && applied.outputFingerprint === item.fingerprint;
    return (all || item.reasons.some((r) => r !== "trailer_playback_unverified")) &&
      (forceReview || !decision || (requireVisual && !hasVisualReview(decision)) || (decision.fingerprint !== item.fingerprint && !matchesApplied) ||
        (retryIncomplete && ["proposed", "incomplete"].includes(decision.status)));
  });
}

const xml = (text) => String(text).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

export async function contactSheets(games, catalogDir, destination) {
  const sharp = (await import("sharp")).default;
  sharp.cache(false); sharp.concurrency(1);
  await mkdir(destination, { recursive: true });
  const sheets = [], perPage = 6, columns = 6, cellWidth = 160, cellHeight = 244;
  for (let start = 0; start < games.length; start += perPage) {
    const selected = games.slice(start, start + perPage), layers = [], items = [];
    for (const [i, game] of selected.entries()) {
      if (!uuid.test(game.id)) throw new Error("invalid_game_id");
      const x = 0, y = i * cellHeight;
      let imageStatus = "missing";
      try {
        const image = await sharp(join(catalogDir, "covers", `${game.id}.webp`), { limitInputPixels: 24_000_000 })
          .resize(144, 192, { fit: "contain", background: "#20262d" }).png().toBuffer();
        layers.push({ input: image, left: x + 8, top: y + 44 }); imageStatus = "loaded";
      } catch { /* Missing/corrupt assets remain visibly empty and recorded in manifest. */ }
      const gallery = [];
      for (const [index, url] of (game.screenshot_urls || []).slice(0, 5).entries()) {
        const match = new RegExp(`^/api/local-catalog/${game.id}/screenshots/([a-f0-9]{64})(?:\\?.*)?$`).exec(url);
        let status = "missing_or_nonlocal";
        if (match) try {
          const image = await sharp(join(catalogDir, "screenshots", game.id, `${match[1]}.webp`), { limitInputPixels: 24_000_000 })
            .resize(152, 154, { fit: "contain", background: "#20262d" }).png().toBuffer();
          layers.push({ input: image, left: (index + 1) * cellWidth + 4, top: y + 52 }); status = "loaded";
        } catch { status = "unreadable"; }
        const source = game.provenance?.gallery?.find?.((entry) => entry.localUrl === url)?.source || "unknown";
        gallery.push({ url, status, source });
      }
      const label = `<svg width="960" height="44"><text x="8" y="15" fill="white" font-size="12">${start + i + 1}. ${xml(game.title.slice(0, 95))} · ${xml(game.qid || game.id.slice(0, 8))} · ${game.screenshot_urls?.length || 0}/5</text><text x="8" y="32" fill="#bbc4cf" font-size="10">${xml((game.platforms || []).join(', ').slice(0, 170))}</text></svg>`;
      layers.push({ input: Buffer.from(label), left: x, top: y });
      items.push({ number: start + i + 1, id: game.id, qid: game.qid, title: game.title, fingerprint: reviewFingerprint(game), imageStatus, gallery });
    }
    const name = `covers-${String(start / perPage + 1).padStart(3, "0")}.webp`;
    await sharp({ create: { width: columns * cellWidth, height: selected.length * cellHeight, channels: 3, background: "#10151b" } })
      .composite(layers).webp({ quality: 78 }).toFile(join(destination, name));
    sheets.push({ file: name, games: items });
  }
  await atomicJson(join(destination, "manifest.json"), { schema: REVIEW_SCHEMA, sheets, visualReviewPerformed: false });
  return sheets;
}

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    limit: { type: "string", default: "1500" }, count: { type: "string", default: "10" },
    input: { type: "string" }, output: { type: "string" }, id: { type: "string", multiple: true },
    all: { type: "boolean", default: false },
    "retry-incomplete": { type: "boolean", default: false },
    "force-review": { type: "boolean", default: false },
    "require-visual": { type: "boolean", default: false },
    populated: { type: "boolean", default: false },
    "target-media-version": { type: "string", default: "0" },
  } });
  const [command = "audit"] = positionals;
  if (!new Set(["audit", "export", "import", "sheets"]).has(command) || positionals.length > 1) throw new Error("usage: review.mjs audit|export|import|sheets [--dir path] [--limit 1500] [--count 10] [--id uuid] [--input file] [--output path] [--all]");
  const limit = Number(values.limit), count = Number(values.count), targetMediaVersion = Number(values["target-media-version"]);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000 || !Number.isInteger(count) || count < 1 || count > 50)
    throw new Error("limit_must_be_1_to_10000_and_count_1_to_50");
  if (!Number.isInteger(targetMediaVersion) || targetMediaVersion < 0) throw new Error("invalid_media_version");
  const dir = resolve(values.dir), reviewDir = join(dir, "review");
  const catalog = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
  await mkdir(reviewDir, { recursive: true });
  const selected = selectReviewGames(catalog, { limit, populated: values.populated, targetMediaVersion, ids: values.id });
  const past = await readReviewRecords(reviewDir), latest = new Map(past.map((d) => [d.gameId, d]));
  if (command === "import") {
    if (!values.input) throw new Error("input_required");
    const payload = JSON.parse(await readFile(resolve(values.input), "utf8"));
    if (payload.schema !== REVIEW_SCHEMA || !Array.isArray(payload.decisions) || !payload.decisions.length || payload.decisions.length > 50)
      throw new Error("invalid_decision_batch");
    if (new Set(payload.decisions.map((d) => d.gameId)).size !== payload.decisions.length) throw new Error("duplicate_decisions");
    const byId = new Map(catalog.games.map((g) => [g.id, g]));
    const decisions = payload.decisions.map((d) => validateDecision(d, byId.get(d.gameId)));
    const path = join(reviewDir, `decisions-${Date.now()}-${randomUUID()}.json`);
    await writeFile(path, JSON.stringify({ schema: REVIEW_SCHEMA, importedAt: new Date().toISOString(), decisions }, null, 2), { flag: "wx" });
    console.log(JSON.stringify({ path, recorded: decisions.length, applied: 0 })); return;
  }
  if (command === "sheets") {
    const output = resolve(values.output || join(reviewDir, `sheets-${Date.now()}`));
    const sheets = await contactSheets(selected, dir, output);
    console.log(JSON.stringify({ output, pages: sheets.length, games: selected.length, visualReviewPerformed: false })); return;
  }
  const items = selected.map((g) => {
    const item = auditGame(g), decision = latest.get(g.id);
    const application = g.provenance?.llmRefinement;
    const applied = decision && application?.inputFingerprint === decision.fingerprint && application.applied === true;
    const matchesApplied = applied && application.outputFingerprint === item.fingerprint;
    return { ...item, llmExecuted: decision?.reviewer?.kind === "llm", decision: decision ? { status: decision.status, note: decision.note,
      stale: decision.fingerprint !== item.fingerprint && !matchesApplied, applied: Boolean(applied),
      applicationIssues: applied ? application.issues || [] : [], reviewer: decision.reviewer, visualInspected: decision.visualInspected === true } : null };
  });
  if (command === "audit") {
    const path = resolve(values.output || join(reviewDir, "audit.json"));
    if (path === join(dir, "catalog.json")) throw new Error("cannot_overwrite_catalog");
    const summary = { total: items.length, needsAttention: items.filter((i) => i.reasons.length).length, recordedLlmReviews: past.filter((d) => d.reviewer.kind === "llm").length };
    await atomicJson(path, { schema: REVIEW_SCHEMA, createdAt: new Date().toISOString(), summary, items });
    console.log(JSON.stringify({ path, ...summary })); return;
  }
  const pending = new Set(pendingReviewGames(selected, past, { all: values.all, retryIncomplete: values["retry-incomplete"], forceReview: values["force-review"], requireVisual: values["require-visual"] }).map((g) => g.id));
  const queue = items.filter((i) => pending.has(i.id)).slice(0, count);
  const byId = new Map(selected.map((g) => [g.id, g]));
  const path = resolve(values.output || join(reviewDir, `batch-${Date.now()}-${randomUUID()}.json`));
  await writeFile(path, JSON.stringify({ schema: REVIEW_SCHEMA, createdAt: new Date().toISOString(), mode: "Refino LLM", llmExecuted: false, requireVisual: values["require-visual"],
    instructions: "Review identity, edition and media. Inspect actual images where possible. Cite evidence. Never use IGDB, RAWG or their CDNs, including to discover media. Never present fanart as official art. Never invent URLs or claim playback/visual inspection you did not perform. Missing historical trailers may remain incomplete. Return schema=1 and decisions; never edit catalog.json. Proposals require worker download, validation and explicit application.",
    games: queue.map((item) => ({ ...item, current: reviewSnapshot(byId.get(item.id)),
      researchContext: { developers: byId.get(item.id).developers || [], publishers: byId.get(item.id).publishers || [] },
      previousReview: latest.get(item.id) || null,
      localCoverPath: `covers/${item.id}.webp` })),
  }, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ path, games: queue.length, llmExecuted: false }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
