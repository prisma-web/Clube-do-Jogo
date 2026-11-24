// A review proposes media; this boundary performs the same guarded download and
// encoding used by the automatic worker. No metadata or collection jobs change.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { validateDecision, reviewFingerprint, REVIEW_SCHEMA } from "./review.mjs";
import { acceptGallery } from "./gallery-assets.mjs";
import { encodeCover, trailerScore } from "./media.mjs";
import { normalize } from "../catalog-pilot/model.mjs";
import { portableDecision } from "./paths.mjs";

const rawDecisionDigest = (d) => createHash("sha256").update(JSON.stringify({
  gameId: d.gameId, fingerprint: d.fingerprint, status: d.status, note: d.note,
  visualInspected: d.visualInspected === true, reviewer: d.reviewer,
  evidence: d.evidence, proposals: d.proposals || {},
})).digest("hex");
/** Machine-independent: evidence paths are hashed in their data-dir-relative form. */
export const decisionDigest = (d) => rawDecisionDigest(portableDecision(d));
/** Digests a decision may carry in catalog provenance; the raw form predates portable paths. */
export const decisionDigests = (d) => [...new Set([decisionDigest(d), rawDecisionDigest(d)])];
export { rawDecisionDigest as legacyDecisionDigest };

export function alreadyApplied(game, decision) {
  if (!game || decision?.gameId !== game.id) return false;
  const current = reviewFingerprint(game), digests = decisionDigests(decision);
  return (game.provenance?.llmRefinementHistory || []).some((entry) =>
    entry.inputFingerprint === decision.fingerprint && entry.outputFingerprint === current &&
    entry.reviewer?.executionId === decision.reviewer?.executionId &&
    digests.includes(entry.decisionDigest) && !entry.issues?.length);
}

// Validate the entire batch before the worker makes even the first media change.
export function validateReviewBatch(payload, games) {
  if (payload?.schema !== REVIEW_SCHEMA || !Array.isArray(payload.decisions) ||
      payload.decisions.length < 1 || payload.decisions.length > 1000)
    throw Error("invalid_review_batch: schema 1 and 1..1000 decisions required");
  const byId = games instanceof Map ? games : new Map(games.map((game) => [game.id, game]));
  const seen = new Set();
  return payload.decisions.map((decision) => {
    if (!decision || seen.has(decision.gameId)) throw Error("duplicate_or_invalid_review_decision");
    seen.add(decision.gameId);
    const game = byId.get(decision.gameId);
    if (!game) throw Error(`unknown_review_game:${decision.gameId}`);
    return alreadyApplied(game, decision) ? decision : validateDecision(decision, game);
  });
}

const placeholder = (raw) => {
  const url = new URL(raw);
  return /(^|\.)(example\.(com|org|net)|localhost|invalid|test)$/.test(url.hostname) ||
    /(?:YOUR[_-]|PLACEHOLDER|<|>|\{\{|\}\})/i.test(raw);
};
function evidenceFor(decision, candidate, visual = false) {
  return decision.evidence.some((e) => (!visual || e.kind === "visual") &&
    [candidate.url, candidate.source].includes(e.source) && e.note.trim());
}
function candidateAllowed(decision, candidate, type) {
  if (placeholder(candidate.url) || placeholder(candidate.source)) throw Error(`${type}: placeholder URL`);
  if (!evidenceFor(decision, candidate)) throw Error(`${type}: source-specific evidence required`);
  if (type === "cover" && (!decision.visualInspected || !evidenceFor(decision, candidate, true)))
    throw Error("cover: visual evidence for the proposed cover required");
}
function youtubeId(raw) {
  const u = new URL(raw), host = u.hostname.replace(/^www\./, "");
  const id = host === "youtu.be" ? u.pathname.slice(1) : ["youtube.com", "youtube-nocookie.com"].includes(host)
    ? (u.pathname === "/watch" ? u.searchParams.get("v") : /^\/embed\/([\w-]+)$/.exec(u.pathname)?.[1]) : null;
  return /^[\w-]{11}$/.test(id || "") ? id : null;
}
const provenance = (candidate, decision, at) => ({
  url: candidate.url, source: candidate.source, discoverySource: candidate.source,
  kind: "Refino LLM", note: candidate.note, review: "identity-reviewed",
  refinedAt: at, reviewer: { ...decision.reviewer },
  reviewFingerprint: decision.fingerprint,
});

/** Call only inside the catalog worker lock. publishCover updates cover+history;
 * publishScreenshot returns its local URL. get must enforce DNS/redirect safety. */
export async function applyReviewDecision(game, input, io) {
  if (alreadyApplied(game, input)) return {
    ...game.provenance.llmRefinementHistory.findLast((entry) => decisionDigests(input).includes(entry.decisionDigest)),
    changed: false, applied: false, alreadyApplied: true, coverChanged: false, galleryAdded: 0,
    galleryReplaced: false, trailerChanged: false,
  };
  const decision = validateDecision(input, game);
  const report = { at: new Date().toISOString(), inputFingerprint: decision.fingerprint,
    decisionDigest: decisionDigest(decision),
    status: decision.status, reviewer: { ...decision.reviewer }, visualInspected: decision.visualInspected === true,
    evidence: portableDecision(decision).evidence, note: decision.note, coverChanged: false, galleryAdded: 0,
    galleryReplaced: false, trailerChanged: false, applied: false, changed: false, issues: [] };
  game.provenance ||= {};
  const attempt = async (fn) => { try { await fn(); } catch (error) { report.issues.push(error.message); } };
  if (["approved", "proposed"].includes(decision.status)) {
    if (decision.proposals.cover) await attempt(async () => {
      const candidate = decision.proposals.cover;
      candidateAllowed(decision, candidate, "cover");
      if (game.provenance.cover?.url === candidate.url) return;
      const response = await io.get(candidate.url, 8_000_000);
      const decoder = sharp(response.bytes, { limitInputPixels: 24_000_000 });
      const m = await decoder.metadata();
      if (!m.width || !m.height || m.width < 240 || m.height < 320) throw Error("cover: image too small");
      // An explicitly inspected horizontal official image remains a valid fallback.
      const { bytes, stored } = await encodeCover(decoder);
      await io.publishCover({ ...provenance(candidate, decision, report.at), width: m.width, height: m.height, ...stored, bytes: bytes.length }, bytes);
      report.coverChanged = true;
    });
    if (decision.proposals.gallery?.length) {
      const replacing = decision.proposals.galleryMode === "replace";
      const candidates = [];
      for (const candidate of decision.proposals.gallery) await attempt(async () => {
        candidateAllowed(decision, candidate, "gallery");
        if (replacing && (decision.status !== "approved" || !decision.visualInspected || !evidenceFor(decision, candidate, true)))
          throw Error("gallery: replacement requires approved candidate-specific visual evidence");
        candidates.push(provenance(candidate, decision, report.at));
      });
      await attempt(async () => {
        if (replacing && candidates.length !== decision.proposals.gallery.length)
          throw Error("gallery: replacement aborted because some candidates lack evidence");
        // Encode to the content-addressed store, but expose no new selection until
        // every proposed replacement passed decoding and deduplication.
        const target = replacing ? { ...game, screenshot_urls: [], provenance: { ...game.provenance, gallery: [] } } : game;
        const result = await acceptGallery(target, candidates, io);
        report.issues.push(...result.issues);
        if (replacing) {
          if (result.added !== candidates.length || result.duplicates || result.issues.length)
            throw Error("gallery: replacement aborted; at least one proposed image failed validation or duplicates another");
          const oldUrls = [...(game.screenshot_urls || [])];
          report.galleryReplaced = JSON.stringify(oldUrls) !== JSON.stringify(target.screenshot_urls);
          report.galleryAdded = target.screenshot_urls.filter((url) => !oldUrls.includes(url)).length;
          if (report.galleryReplaced) (game.provenance.galleryHistory ||= []).push({
            urls: oldUrls, assets: structuredClone(game.provenance.gallery || []), replacedAt: report.at,
            reviewer: { ...decision.reviewer }, inputFingerprint: decision.fingerprint,
          });
          game.screenshot_urls = target.screenshot_urls;
          game.provenance.gallery = target.provenance.gallery;
        } else report.galleryAdded = result.added;
      });
    }
    if (decision.proposals.trailer) await attempt(async () => {
      const candidate = decision.proposals.trailer;
      candidateAllowed(decision, candidate, "trailer");
      const id = youtubeId(candidate.url);
      if (!id) throw Error("trailer: unsupported YouTube URL");
      const url = `https://www.youtube.com/watch?v=${id}`;
      if (game.trailer_url === url) return;
      const response = await io.get(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, 200_000);
      const data = JSON.parse(response.bytes.toString());
      const exactReviewedTitle = normalize(data.title || "") === normalize(candidate.title);
      // Proposed titles can be hypotheses from blocked search results. The live
      // oEmbed title still has to pass the game's identity/edition policy below.
      if (decision.status === "approved" && !exactReviewedTitle) throw Error("trailer: reviewed title changed or mismatched");
      // The reviewer vouched for this exact video; the title policy still bars fan videos,
      // sequels and other editions (trailer-match.mjs, `reviewed`).
      const score = trailerScore(data, game, { official: false, reviewed: true });
      if (!score) throw Error("trailer: game or edition identity mismatch");
      if (game.trailer_url) (game.provenance.trailerHistory ||= []).push({ ...game.provenance.trailer, url: game.trailer_url, replacedAt: report.at });
      game.trailer_url = url;
      game.provenance.trailer = { ...provenance(candidate, decision, report.at), url, id, title: data.title,
        proposedTitle: candidate.title, actualTitle: data.title,
        titleConfirmMethod: exactReviewedTitle ? "oembed_matches_reviewed_title" : "oembed_identity_verified_from_proposal",
        channel: data.author_name, score, playbackTested: false };
      report.trailerChanged = true;
    });
  }
  report.changed = report.coverChanged || report.galleryAdded > 0 || report.galleryReplaced || report.trailerChanged;
  report.applied = report.changed;
  report.outputFingerprint = reviewFingerprint(game);
  (game.provenance.llmRefinementHistory ||= []).push(report);
  game.provenance.llmRefinement = report;
  return report;
}
