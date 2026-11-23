// Bilingual synopses: one entry per language (pt-BR and en), stored side by side on each game
// as `game.synopses`, each with its own provenance and review status. Nothing here does I/O.
//
//   game.synopses = {
//     schema: 1,
//     original: "en" | "pt-BR",          // language of the text the collector took from a source
//     languages: { "pt-BR"?: Entry, en?: Entry },
//   }
//   Entry = {
//     text, language, kind: "verbatim_extract" | "original_rewrite",
//     status: "draft" | "approved" | "rejected",
//     approvedBy?: "collector" | "studio" | "cli",   // collector = accepted by the collection policy, not by a person
//     source: { url, license, attribution, history, method },   // where the text (or, for a rewrite, its facts) came from
//     basedOn?: { language, textSha256 },                         // rewrite: the reference text it was written from
//     llm?: { provider, model, effort, runId, generatedAt, confidence, notes, words, trigramOverlap, flags },
//     detection?: { method, result, confidence },                 // how the language of a collected text was decided
//     edited?: true, review?: { by, at, note }, createdAt, updatedAt,
//   }
//
// Display rule (the app and the derived `description` field):
//   1. pt-BR entry with status "approved" and non-empty text  -> pt-BR
//   2. otherwise the original-language entry, unless it was rejected
//   3. otherwise no synopsis ("").
// A pt-BR draft is never shown; an English rewrite is never shown (the original always wins over it).
// `game.description` is kept equal to the displayed text so every older reader keeps working.
import { createHash } from "node:crypto";

export const SYNOPSES_SCHEMA = 1;
export const LANGUAGES = ["pt-BR", "en"];
export const STATUSES = ["draft", "approved", "rejected"];
export const KINDS = ["verbatim_extract", "original_rewrite"];
export const DETECTION_METHOD = "stopword-heuristic-v1";
export const sha256 = (text) => createHash("sha256").update(String(text ?? "")).digest("hex");
const nonEmpty = (text) => typeof text === "string" && text.trim().length > 0;
const plain = (value) => value && typeof value === "object" && !Array.isArray(value);

// Same word lists and thresholds as the studio's synopsisLanguage (studio-model.ts).
const ptWords = new Set(
  "de que não nao uma um para com os dos das da do em no na nos nas ao aos é seu sua seus suas jogo jogos jogador jogadores você voce pelo pela sobre mais como entre também tambem onde cada mundo".split(" "));
const enWords = new Set(
  "the and of to is with an game games player players you your its this that for from by was are which their into features world".split(" "));
/** Stop-word heuristic: "pt" | "en" | "other" | "none". */
export function heuristicLanguage(text) {
  if (!nonEmpty(text)) return "none";
  let pt = 0, en = 0;
  for (const word of text.toLocaleLowerCase("pt-BR").split(/[^\p{L}]+/u)) {
    if (ptWords.has(word)) pt++;
    if (enWords.has(word)) en++;
  }
  if (pt >= 2 && pt > en * 1.5) return "pt";
  if (en >= 2 && en > pt * 1.5) return "en";
  return "other";
}
const STOP_PT = /\b(o|a|os|as|um|uma|de|do|da|dos|das|em|no|na|nos|nas|que|com|para|por|se|seu|sua|é|são|jogo|jogador)\b/g;
const STOP_EN = /\b(the|a|an|of|in|on|and|to|is|are|with|for|by|his|her|their|game|player|players)\b/g;
/** Binary tie-breaker used by the pilot (pilot.mjs looksPortuguese). */
export const looksPortuguese = (text) => {
  const t = ` ${String(text || "").toLowerCase()} `;
  return (t.match(STOP_PT) || []).length > (t.match(STOP_EN) || []).length;
};
/** Language of a collected text. "other" results fall back to diacritics + the binary test, with low confidence. */
export function detectLanguage(text) {
  const result = heuristicLanguage(text);
  if (result === "none") return null;
  if (result === "pt") return { language: "pt-BR", detection: { method: DETECTION_METHOD, result, confidence: "medium" } };
  if (result === "en") return { language: "en", detection: { method: DETECTION_METHOD, result, confidence: "medium" } };
  // Short taglines carry few stop words. Only strong Portuguese cues count: anything else is
  // recorded as "en" so the generator still writes a pt-BR text for it (French, Finnish, ...).
  const portuguese = /[ãõ]/i.test(text) || looksPortuguese(text);
  return { language: portuguese ? "pt-BR" : "en", detection: { method: DETECTION_METHOD, result, confidence: "low" } };
}

/** Share of the candidate's word trigrams that also occur in the source (0 = fully original). */
export function trigramOverlap(candidate, source) {
  const grams = (text) => {
    const words = String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]+/g) || [];
    return new Set(words.slice(2).map((_, i) => words.slice(i, i + 3).join(" ")));
  };
  const a = grams(candidate), b = grams(source);
  if (!a.size) return 0;
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared++;
  return shared / a.size;
}
export const wordCount = (text) => (String(text || "").trim().match(/\S+/g) || []).length;

const entryOf = (game, language) => {
  const entry = game?.synopses?.languages?.[language];
  return plain(entry) ? entry : null;
};
export const synopsisEntry = entryOf;
export const originalLanguage = (game) => LANGUAGES.includes(game?.synopses?.original) ? game.synopses.original : null;

/** What the app shows: { language, text, reason }. Legacy games without `synopses` show `description`. */
export function displaySynopsis(game) {
  if (!plain(game?.synopses) || !plain(game.synopses.languages))
    return { language: null, text: typeof game?.description === "string" ? game.description : "", reason: "legacy" };
  const pt = entryOf(game, "pt-BR");
  if (pt?.status === "approved" && nonEmpty(pt.text))
    return { language: "pt-BR", text: pt.text, reason: originalLanguage(game) === "pt-BR" ? "original" : "approved_pt_br" };
  const original = originalLanguage(game), entry = original && entryOf(game, original);
  if (entry && entry.status !== "rejected" && nonEmpty(entry.text)) return { language: original, text: entry.text, reason: "original" };
  return { language: null, text: "", reason: "none" };
}

/** Text the Refino LLM fingerprint covers: the collected original, so approving a pt-BR text never stales a review. */
export function sourceSynopsisText(game) {
  const original = originalLanguage(game), entry = original && entryOf(game, original);
  if (!entry) return game?.description || "";
  return entry.status === "rejected" ? "" : entry.text || "";
}

/** Keeps the derived `description` equal to the displayed text. Returns true when it changed. */
export function syncDescription(game) {
  const { text } = displaySynopsis(game);
  if ((game.description || "") === text) return false;
  game.description = text;
  return true;
}

function sourceFromProvenance(provenance = {}) {
  const source = {};
  for (const [key, from] of [["url", "source"], ["url", "url"], ["license", "license"], ["attribution", "attribution"],
    ["history", "history"], ["method", "method"], ["mode", "mode"], ["languageNote", "language"]])
    if (source[key] === undefined && typeof provenance[from] === "string" && provenance[from]) source[key] = provenance[from];
  return source;
}

// The 08/09 seed texts were written in pt-BR by the track A research prompt (Codex CLI, gpt-5.6-luna/high)
// and published after its adversarial review (docs/catalog-pilot.md): rewrites, not source extracts.
const TRACK_A_SEED = /^Texto do catálogo inicial revisado/;

/** Entry for the text the catalog already shows, accepted by the collection policy. */
export function collectedEntry(text, provenance, at) {
  const detected = detectLanguage(text);
  if (!detected) return null;
  const entry = { text, language: detected.language, kind: "verbatim_extract", status: "approved", approvedBy: "collector",
    source: sourceFromProvenance(provenance), detection: detected.detection, createdAt: at, updatedAt: at };
  if (TRACK_A_SEED.test(provenance?.method || ""))
    Object.assign(entry, { kind: "original_rewrite", approvedBy: "catalog-pilot-review",
      llm: { provider: "codex_cli", model: "gpt-5.6-luna", effort: "high", runId: null, generatedAt: null,
        notes: "Track A research prompt; published in the 2026-09-08 pilot snapshot after adversarial review" } });
  return entry;
}

/** Idempotent migration of a legacy game: `description` becomes the original-language entry. */
export function migrateGame(game, at = new Date().toISOString()) {
  if (plain(game.synopses)) return false;
  if (!nonEmpty(game.description)) return false;
  const entry = collectedEntry(game.description, game.provenance?.synopsis, at);
  game.synopses = { schema: SYNOPSES_SCHEMA, original: entry.language, languages: { [entry.language]: entry } };
  return true;
}

/** The collector found a source text: it becomes (or replaces) the original. Returns the replaced entry, if any. */
export function setCollectedSynopsis(game, text, provenance, at = new Date().toISOString()) {
  game.provenance ||= {};
  game.provenance.synopsis = provenance;
  if (!nonEmpty(text)) { game.description = text || ""; return null; }
  migrateGame(game, at);
  const entry = collectedEntry(text, provenance, at);
  game.synopses ||= { schema: SYNOPSES_SCHEMA, original: entry.language, languages: {} };
  const previous = entryOf(game, entry.language), oldOriginal = originalLanguage(game);
  if (previous) (game.synopses.replaced ||= []).push({ ...previous, replacedAt: at });
  // A rejected original in the other language must not block generating that language later.
  if (oldOriginal && oldOriginal !== entry.language && entryOf(game, oldOriginal)?.status === "rejected") {
    (game.synopses.replaced ||= []).push({ ...entryOf(game, oldOriginal), replacedAt: at });
    delete game.synopses.languages[oldOriginal];
  }
  game.synopses.original = entry.language;
  game.synopses.languages[entry.language] = entry;
  syncDescription(game);
  return previous;
}

/** Collector `--reject-synopsis`: the original is kept with status "rejected" (and in rejectedSynopses as before). */
export function rejectCollectedSynopsis(game, reason, at = new Date().toISOString()) {
  migrateGame(game, at);
  const original = originalLanguage(game), entry = original && entryOf(game, original);
  if (entry) {
    Object.assign(entry, { status: "rejected", review: { by: "collector", at, note: reason }, updatedAt: at });
    // Rewrites written from the rejected text inherit the problem (e.g. it described another game).
    const hash = sha256(entry.text);
    for (const language of LANGUAGES) {
      const rewrite = entryOf(game, language);
      if (rewrite?.kind === "original_rewrite" && rewrite.basedOn?.textSha256 === hash && rewrite.status !== "rejected") {
        Object.assign(rewrite, { status: "rejected", review: { by: "collector", at, note: `reference_rejected: ${reason}` }, updatedAt: at });
        delete rewrite.approvedBy;
      }
    }
  }
  syncDescription(game);
}

export class SynopsisActionError extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}

/** Entry written by the generator. Never approved here. */
export function generatedEntry({ text, language, reference, referenceLanguage, execution, item, at }) {
  const overlap = Number(trigramOverlap(text, reference.text).toFixed(3)), words = wordCount(text);
  const flags = [];
  if (overlap > 0.2) flags.push("high_overlap");
  if (words < 40 || words > 140) flags.push("length_out_of_range");
  const detected = heuristicLanguage(text);
  if ((language === "pt-BR" && detected !== "pt") || (language === "en" && detected !== "en")) flags.push("language_mismatch");
  if (item.confidence === "low") flags.push("low_confidence");
  return { text, language, kind: "original_rewrite", status: "draft",
    source: { ...reference.source, method: `Reescrita original a partir dos fatos do texto em ${referenceLanguage}; não é tradução nem cópia` },
    basedOn: { language: referenceLanguage, textSha256: sha256(reference.text) },
    llm: { provider: execution.provider, model: execution.model, effort: execution.effort, runId: execution.runId,
      generatedAt: at, confidence: item.confidence, notes: item.notes || "", words, trigramOverlap: overlap, flags },
    createdAt: at, updatedAt: at };
}

/** Reference for generating `target`: the approved original in the other language. */
export function referenceFor(game, target) {
  const original = originalLanguage(game);
  if (!original || original === target) return null;
  const entry = entryOf(game, original);
  if (!entry || entry.status === "rejected" || !nonEmpty(entry.text)) return null;
  return { language: original, text: entry.text, source: { ...entry.source } };
}

/** Whether `target` is missing and can be generated. Drafts and approved texts are never overwritten. */
export function needsGeneration(game, target, { includeRejected = false } = {}) {
  if (!referenceFor(game, target)) return false;
  const existing = entryOf(game, target);
  if (!existing) return true;
  return includeRejected && existing.status === "rejected" && existing.kind === "original_rewrite";
}

/** Writes a generated draft unless the reference changed or a text appeared meanwhile. Returns { ok, reason }. */
export function applyGeneratedDraft(game, entry, { includeRejected = false } = {}) {
  const reference = referenceFor(game, entry.language);
  if (!reference) return { ok: false, reason: "no_reference" };
  if (sha256(reference.text) !== entry.basedOn.textSha256) return { ok: false, reason: "reference_changed" };
  if (!needsGeneration(game, entry.language, { includeRejected })) return { ok: false, reason: "already_present" };
  const previous = entryOf(game, entry.language);
  if (previous) (game.synopses.replaced ||= []).push({ ...previous, replacedAt: entry.createdAt });
  game.synopses.languages[entry.language] = entry;
  return { ok: true, changedDisplay: syncDescription(game) };
}

/**
 * Studio/CLI review action on a generated text. action: approve | reject | edit (edit keeps it a draft).
 * `expected` is the entry's updatedAt the reviewer saw (optimistic concurrency). Returns the audit record.
 */
export function reviewSynopsis(game, { language, action, text, note, expected, actor = "studio" }, at = new Date().toISOString()) {
  if (!LANGUAGES.includes(language)) throw new SynopsisActionError("invalid_language", 400);
  if (!["approve", "reject", "edit"].includes(action)) throw new SynopsisActionError("invalid_action", 400);
  const entry = entryOf(game, language);
  if (!entry) throw new SynopsisActionError("synopsis_not_found", 404);
  // The original is what the collector shows; it is rejected with `build.mjs collect --reject-synopsis`.
  if (language === originalLanguage(game)) throw new SynopsisActionError("original_text_is_reviewed_by_the_collector");
  if (expected !== undefined && expected !== entry.updatedAt) throw new SynopsisActionError("synopsis_changed_meanwhile");
  const reference = referenceFor(game, language);
  const before = { status: entry.status, textSha256: sha256(entry.text) }, previousText = entry.text;
  if (action === "approve") {
    if (entry.status === "approved") throw new SynopsisActionError("already_approved");
    if (!reference || sha256(reference.text) !== entry.basedOn?.textSha256) throw new SynopsisActionError("reference_changed_regenerate");
    Object.assign(entry, { status: "approved", approvedBy: actor });
  } else if (action === "reject") {
    if (entry.status === "rejected") throw new SynopsisActionError("already_rejected");
    entry.status = "rejected";
    delete entry.approvedBy;
  } else {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 2000) throw new SynopsisActionError("edit_text_must_have_1_to_2000_chars", 400);
    if (clean === entry.text) throw new SynopsisActionError("edit_without_change", 400);
    const words = wordCount(clean);
    Object.assign(entry, { text: clean, status: "draft", edited: true });
    delete entry.approvedBy;
    if (reference) entry.editCheck = { words, trigramOverlap: Number(trigramOverlap(clean, reference.text).toFixed(3)) };
  }
  entry.review = { by: actor, at, note: note ? String(note).slice(0, 500) : "" };
  entry.updatedAt = at;
  const changedDisplay = syncDescription(game);
  if (changedDisplay) game.revision = (Number(game.revision) || 1) + 1;
  return { at, actor, gameId: game.id, language, action, from: before,
    to: { status: entry.status, textSha256: sha256(entry.text) },
    ...(action === "edit" ? { previousText, text: entry.text } : {}),
    note: entry.review.note, displayChanged: changedDisplay, revision: game.revision };
}

/** Per-language coverage counts for the dashboard and `status`. */
export function coverage(games) {
  const blank = () => ({ total: 0, collected: 0, approvedRewrite: 0, draft: 0, rejected: 0, missing: 0, flagged: 0 });
  const result = { games: games.length, withSynopsis: 0, legacy: 0, display: { "pt-BR": 0, en: 0, none: 0 },
    original: { "pt-BR": 0, en: 0 }, lowConfidenceDetection: 0, languages: { "pt-BR": blank(), en: blank() } };
  for (const game of games) {
    const display = displaySynopsis(game);
    if (!plain(game.synopses)) {
      if (nonEmpty(game.description)) result.legacy++;
      result.display.none += nonEmpty(game.description) ? 0 : 1;
      continue;
    }
    result.withSynopsis++;
    result.display[display.language || "none"]++;
    const original = originalLanguage(game);
    if (original) result.original[original]++;
    if (entryOf(game, original)?.detection?.confidence === "low") result.lowConfidenceDetection++;
    for (const language of LANGUAGES) {
      const entry = entryOf(game, language), bucket = result.languages[language];
      if (!entry) { bucket.missing++; continue; }
      bucket.total++;
      if (language === original) bucket[entry.status === "rejected" ? "rejected" : "collected"]++;
      else bucket[entry.status === "approved" ? "approvedRewrite" : entry.status]++;
      if (entry.llm?.flags?.length && entry.status === "draft") bucket.flagged++;
    }
  }
  return result;
}
