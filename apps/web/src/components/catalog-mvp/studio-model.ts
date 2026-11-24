// Pure, framework-free model for the local catalog studio. Imported by server
// components and by `node --test` (keep relative imports type-only).
import { createHash } from "node:crypto";

type Json = Record<string, unknown>;
export type CoverProvenance = {
  url?: string;
  source?: string;
  kind?: string;
  review?: string;
  width?: number;
  height?: number;
  license?: string;
  attribution?: string;
  credit?: string;
  /** Size of the stored WebP (the source size is `width`×`height`). */
  storedWidth?: number;
  storedHeight?: number;
  orientation?: string;
  bytes?: number;
  compression?: MediaCompression;
};
export type MediaCompression = {
  format?: string;
  quality?: number;
  maxWidth?: number;
  maxHeight?: number;
  /** "kept": already within the limits, bytes untouched; "resized": scaled down once. */
  status?: string;
  at?: string;
};
export type StoredFile = {
  width?: number;
  height?: number;
  bytes?: number;
  orientation?: string;
  compression?: MediaCompression;
};
/** App-facing edition of a paired release: a title and a local cover URL. */
export type Edition = { title?: string; cover?: string };
export type EditionProvenance = {
  qid?: string;
  title?: string;
  url?: string;
  source?: string;
  kind?: string;
  review?: string;
  archiveTitle?: string;
  width?: number;
  height?: number;
  bytes?: number;
  sha256?: string;
  localUrl?: string;
};
export type GalleryProvenance = {
  url?: string;
  source?: string;
  kind?: string;
  platform?: string;
  width?: number;
  height?: number;
  localUrl?: string;
  license?: string;
  reviewer?: { model?: string };
  compression?: MediaCompression;
};
export type TrailerProvenance = {
  url?: string;
  source?: string;
  discoverySource?: string;
  kind?: string;
  method?: string;
  title?: string;
  channel?: string;
  official?: boolean;
  score?: number;
  oembed?: boolean;
  /** "noembed.com" when youtube.com was unreachable from the collecting machine. */
  oembedVia?: string;
  reviewedBy?: string;
  playbackTested?: boolean;
  titleConfirmMethod?: string;
  reviewer?: { model?: string };
};
export type LlmApplication = {
  at?: string;
  inputFingerprint?: string;
  outputFingerprint?: string;
  status?: string;
  applied?: boolean;
  changed?: boolean;
  coverChanged?: boolean;
  galleryAdded?: number;
  galleryReplaced?: boolean;
  trailerChanged?: boolean;
  issues?: string[];
  reviewer?: Reviewer;
};
export type SynopsisLanguageCode = "pt-BR" | "en";
export const SYNOPSIS_LANGUAGES: SynopsisLanguageCode[] = ["pt-BR", "en"];
/** One language of `game.synopses` (scripts/catalog-mvp/synopses.mjs documents the model). */
export type SynopsisEntry = {
  text?: string;
  language?: SynopsisLanguageCode;
  kind?: "verbatim_extract" | "original_rewrite";
  status?: "draft" | "approved" | "rejected";
  approvedBy?: string;
  source?: {
    url?: string;
    license?: string;
    attribution?: string;
    history?: string;
    method?: string;
  };
  basedOn?: { language?: string; textSha256?: string };
  llm?: {
    provider?: string;
    model?: string;
    effort?: string;
    runId?: string | null;
    generatedAt?: string | null;
    confidence?: string;
    notes?: string;
    words?: number;
    trigramOverlap?: number;
    flags?: string[];
  };
  detection?: { method?: string; result?: string; confidence?: string };
  edited?: boolean;
  editCheck?: { words?: number; trigramOverlap?: number };
  review?: { by?: string; at?: string; note?: string };
  createdAt?: string;
  updatedAt?: string;
};
export type Synopses = {
  schema?: number;
  original?: SynopsisLanguageCode;
  languages?: Partial<Record<SynopsisLanguageCode, SynopsisEntry>>;
};
export type RawGame = Json & {
  id: string;
  qid?: string;
  title?: string;
  aliases?: string[];
  description?: string;
  platforms?: string[];
  genres?: string[];
  developers?: string[];
  publishers?: string[];
  release_year?: number | null;
  image_url?: string | null;
  screenshot_urls?: string[];
  trailer_url?: string | null;
  editions?: Edition[];
  readiness?: string;
  revision?: number;
  priority?: number;
  issues?: string[];
  synopses?: Synopses;
  provenance?: Json & {
    wikidata?: string;
    cover?: CoverProvenance;
    gallery?: GalleryProvenance[];
    trailer?: TrailerProvenance;
    synopsis?: {
      source?: string;
      method?: string;
      license?: string;
      attribution?: string;
    };
    mediaRefinement?: { version?: number; at?: string; issues?: string[] };
    releaseYear?: string;
    releaseYearDerived?: { year?: number; previous?: number | null; basis?: string; at?: string };
    editions?: EditionProvenance[];
    editionsMissing?: string[];
    /** Stored cover file as measured by optimize-media.mjs (outside the review fingerprint). */
    coverFile?: StoredFile;
    galleryFiles?: Record<string, StoredFile>;
    llmRefinement?: LlmApplication;
    llmRefinementHistory?: LlmApplication[];
  };
};
export type Reviewer = {
  kind?: string;
  name?: string;
  model?: string;
  effort?: string;
  executionId?: string;
  provider?: string;
};
export type Candidate = { url: string; source?: string; note?: string; title?: string };
export type Decision = {
  gameId: string;
  fingerprint?: string;
  status: string;
  note?: string;
  visualInspected?: boolean;
  evidence?: { kind?: string; source?: string; note?: string }[];
  proposals?: {
    cover?: Candidate | null;
    gallery?: Candidate[] | null;
    galleryMode?: string;
    trailer?: Candidate | null;
  };
  reviewer?: Reviewer;
  /** Added by the studio loader: the sidecar file the decision came from. */
  file?: string;
};

export const DECISION_STATUSES = [
  "approved",
  "proposed",
  "incomplete",
  "dismissed",
] as const;
export const decisionLabels: Record<string, string> = {
  approved: "Aprovada",
  proposed: "Proposta",
  incomplete: "Incompleta",
  dismissed: "Sem mudança",
};
export const gapLabels: Record<string, string> = {
  missing_cover: "Sem capa",
  cover_dimensions_unknown: "Dimensões da capa desconhecidas",
  nonportrait_cover: "Capa horizontal",
  low_resolution_cover: "Capa em baixa resolução",
  gallery_below_five: "Galeria com menos de 5",
  duplicate_gallery_urls: "Imagens repetidas",
  missing_trailer: "Sem trailer",
  trailer_evidence_incomplete: "Fonte do trailer incompleta",
  trailer_identity_review: "Conferir jogo do trailer",
  trailer_playback_unverified: "Reprodução não testada",
  missing_synopsis: "Sem sinopse",
  synopsis_not_ptbr: "App sem sinopse em pt-BR",
  synopsis_ptbr_draft: "pt-BR aguardando revisão",
  synopsis_en_missing: "Sem sinopse em inglês",
  missing_year: "Sem ano",
  missing_platforms: "Sem plataformas",
  missing_genres: "Sem gêneros",
  identity_or_edition_issue: "Conferir edição",
};
/** Gaps offered as list filters, in the order a reviewer usually works on them. */
export const filterGaps = [
  "missing_cover",
  "nonportrait_cover",
  "gallery_below_five",
  "missing_trailer",
  "missing_synopsis",
  "synopsis_not_ptbr",
  "synopsis_ptbr_draft",
  "synopsis_en_missing",
  "missing_year",
  "identity_or_edition_issue",
  "trailer_identity_review",
] as const;
/** Technical checks that never need research by themselves. */
export const minorGaps = new Set(["trailer_playback_unverified"]);

const identityPattern = /identity|edition|ambig|mismatch/i;
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

export const normalizeText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR");

const plain = (value: unknown): value is Json =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const filled = (text: unknown): text is string =>
  typeof text === "string" && text.trim().length > 0;
const synopsisEntry = (game: RawGame, language: SynopsisLanguageCode) => {
  const entry = game.synopses?.languages?.[language];
  return plain(entry) ? entry : null;
};
const originalLanguage = (game: RawGame) =>
  game.synopses?.original === "pt-BR" || game.synopses?.original === "en"
    ? game.synopses.original
    : null;
export type DisplayedSynopsis = {
  language: SynopsisLanguageCode | null;
  text: string;
  reason: "legacy" | "approved_pt_br" | "original" | "none";
};
/** Mirrors scripts/catalog-mvp/synopses.mjs displaySynopsis (approved pt-BR, else the original). */
export function displaySynopsis(game: RawGame): DisplayedSynopsis {
  if (!plain(game.synopses) || !plain(game.synopses.languages))
    return {
      language: null,
      text: typeof game.description === "string" ? game.description : "",
      reason: "legacy",
    };
  const pt = synopsisEntry(game, "pt-BR");
  if (pt?.status === "approved" && filled(pt.text))
    return {
      language: "pt-BR",
      text: pt.text,
      reason: originalLanguage(game) === "pt-BR" ? "original" : "approved_pt_br",
    };
  const original = originalLanguage(game);
  const entry = original && synopsisEntry(game, original);
  if (entry && entry.status !== "rejected" && filled(entry.text))
    return { language: original, text: entry.text, reason: "original" };
  return { language: null, text: "", reason: "none" };
}
/** Mirrors synopses.mjs sourceSynopsisText: the collected original covered by review fingerprints. */
export function sourceSynopsisText(game: RawGame) {
  const original = originalLanguage(game);
  const entry = original && synopsisEntry(game, original);
  if (!entry) return game.description || "";
  return entry.status === "rejected" ? "" : entry.text || "";
}
export { synopsisEntry, originalLanguage };

/** Mirrors scripts/catalog-mvp/review.mjs reviewSnapshot/reviewFingerprint exactly. */
export function reviewFingerprint(game: RawGame) {
  const snapshot = {
    id: game.id,
    qid: game.qid,
    title: game.title,
    aliases: game.aliases || [],
    platforms: game.platforms || [],
    // Same rule as review.mjs reviewedYear: a year derived from rows already on the record.
    releaseYear:
      game.provenance?.releaseYearDerived &&
      game.provenance.releaseYearDerived.year === game.release_year
        ? (game.provenance.releaseYearDerived.previous ?? null)
        : game.release_year,
    description: sourceSynopsisText(game),
    cover: game.image_url || null,
    gallery: game.screenshot_urls || [],
    trailer: game.trailer_url || null,
    identityIssues: (game.issues || []).filter((issue) =>
      identityPattern.test(String(issue)),
    ),
    provenance: {
      cover: game.provenance?.cover || null,
      gallery: game.provenance?.gallery || null,
      trailer: game.provenance?.trailer || null,
    },
  };
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

const ptWords = new Set(
  "de que não nao uma um para com os dos das da do em no na nos nas ao aos é seu sua seus suas jogo jogos jogador jogadores você voce pelo pela sobre mais como entre também tambem onde cada mundo".split(
    " ",
  ),
);
const enWords = new Set(
  "the and of to is with an game games player players you your its this that for from by was are which their into features world".split(
    " ",
  ),
);
export type SynopsisLanguage = "pt" | "en" | "other" | "none";
/** Stop-word heuristic. Good enough for coverage counts, not a language detector. */
export function synopsisLanguage(text: string | undefined): SynopsisLanguage {
  const words = (text || "").toLocaleLowerCase("pt-BR").split(/[^\p{L}]+/u);
  if (!text?.trim()) return "none";
  let pt = 0,
    en = 0;
  for (const word of words) {
    if (ptWords.has(word)) pt++;
    if (enWords.has(word)) en++;
  }
  if (pt >= 2 && pt > en * 1.5) return "pt";
  if (en >= 2 && en > pt * 1.5) return "en";
  return "other";
}

export const portrait = (cover?: CoverProvenance | null) =>
  Number(cover?.height) > Number(cover?.width) * 1.15;

export type CoverShape = "vertical" | "horizontal" | "square" | "unknown" | "missing";
export const coverShapeLabels: Record<CoverShape, string> = {
  vertical: "Capa vertical",
  horizontal: "Capa horizontal",
  square: "Capa quadrada",
  unknown: "Capa sem dimensões",
  missing: "Sem capa",
};
/** Shape of the stored cover (15% tolerance either way counts as square). */
/** Size of the stored cover: the measured file, else what the encoder or the source recorded. */
export function storedCover(game: RawGame): StoredFile {
  const cover = game.provenance?.cover, file = game.provenance?.coverFile;
  return {
    width: Number(file?.width || cover?.storedWidth || cover?.width) || undefined,
    height: Number(file?.height || cover?.storedHeight || cover?.height) || undefined,
    bytes: file?.bytes || cover?.bytes,
    compression: file?.compression || cover?.compression,
  };
}
export function coverShape(game: RawGame): CoverShape {
  if (!game.image_url) return "missing";
  const { width = 0, height = 0 } = storedCover(game);
  if (!(width > 0 && height > 0)) return "unknown";
  if (height > width * 1.15) return "vertical";
  return width > height * 1.15 ? "horizontal" : "square";
}
/** Editions the app accepts: local, content-addressed covers of this game, two to five. */
export function editionList(game: RawGame) {
  const prefix = `/api/local-catalog/${game.id}/cover?edition=`;
  const list = (Array.isArray(game.editions) ? game.editions : []).flatMap((edition) => {
    const title = typeof edition?.title === "string" ? edition.title.trim() : "";
    const cover = typeof edition?.cover === "string" ? edition.cover : "";
    const hash = cover.startsWith(prefix) ? cover.slice(prefix.length) : "";
    return title && /^[a-f0-9]{64}$/.test(hash) ? [{ title, cover, hash }] : [];
  });
  return list.length >= 2 ? list.slice(0, 5) : [];
}
/** Cover URL with the hints GameCover reads (same rule as file-catalog.ts fileCatalogCoverUrl). */
export function coverSrc(game: RawGame, version: string | number) {
  const query = new URLSearchParams({ v: String(version) });
  const editions = editionList(game).length;
  const { width = 0, height = 0 } = storedCover(game);
  if (editions) query.set("editions", String(editions));
  else if (width > 0 && height > 0 && width / height > 0.82) query.set("fit", "contain");
  return `/api/local-catalog/${game.id}/cover?${query}`;
}
/** Text for a compression record, or the fact that the media pass has not measured the file. */
export function compressionLabel(compression: MediaCompression | undefined) {
  if (compression?.format !== "webp") return "sem registro de compressão";
  const limit = compression.maxHeight
    ? `${compression.maxWidth ?? "—"}×${compression.maxHeight}`
    : `${compression.maxWidth ?? "—"} de largura`;
  const how =
    compression.status === "kept"
      ? "já dentro do limite, bytes preservados"
      : compression.status === "resized"
        ? "reduzida uma vez"
        : compression.status === "oversize"
          ? "acima do limite"
          : "codificada na coleta";
  return `WebP · qualidade ${compression.quality ?? "—"} · limite ${limit} · ${how}`;
}

/** Language of the text the app shows: from `synopses` when present, else the heuristic. */
export function displayedLanguage(game: RawGame): SynopsisLanguage {
  const shown = displaySynopsis(game);
  if (shown.reason === "legacy") return synopsisLanguage(shown.text);
  return shown.language === "pt-BR" ? "pt" : shown.language === "en" ? "en" : "none";
}

/** Same reasons as review.mjs auditGame, minus the trailer-title scoring (merged from audit.json). */
export function gameGaps(game: RawGame, language = displayedLanguage(game)) {
  const gaps: string[] = [];
  const cover = game.provenance?.cover;
  const trailer = game.provenance?.trailer;
  if (!game.image_url) gaps.push("missing_cover");
  else if (!cover?.width || !cover?.height) gaps.push("cover_dimensions_unknown");
  else {
    if (!portrait(cover)) gaps.push("nonportrait_cover");
    if (cover.width < 240 || cover.height < 320) gaps.push("low_resolution_cover");
  }
  const gallery = strings(game.screenshot_urls);
  if (new Set(gallery).size < 5) gaps.push("gallery_below_five");
  if (new Set(gallery).size !== gallery.length) gaps.push("duplicate_gallery_urls");
  if (!game.trailer_url) gaps.push("missing_trailer");
  else {
    if (!trailer?.title || !(trailer.discoverySource || trailer.source))
      gaps.push("trailer_evidence_incomplete");
    if (!trailer?.playbackTested) gaps.push("trailer_playback_unverified");
  }
  if (language === "none") gaps.push("missing_synopsis");
  else if (language !== "pt") gaps.push("synopsis_not_ptbr");
  if (synopsisEntry(game, "pt-BR")?.status === "draft") gaps.push("synopsis_ptbr_draft");
  if (language !== "none" && game.synopses && !synopsisEntry(game, "en"))
    gaps.push("synopsis_en_missing");
  if (!game.release_year) gaps.push("missing_year");
  if (!strings(game.platforms).length) gaps.push("missing_platforms");
  if (!strings(game.genres).length) gaps.push("missing_genres");
  if (strings(game.issues).some((issue) => identityPattern.test(issue)))
    gaps.push("identity_or_edition_issue");
  return gaps;
}

export type DecisionState = {
  status: string;
  stale: boolean;
  applied: boolean;
  applicationIssues: string[];
  model: string;
  reviews: number;
};
/** Latest decision vs. current content, as review.mjs audit computes it. */
export function decisionState(
  game: RawGame,
  history: Decision[] | undefined,
  fingerprint = reviewFingerprint(game),
): DecisionState | null {
  const decision = history?.at(-1);
  if (!decision) return null;
  const application = game.provenance?.llmRefinement;
  const applied =
    application?.inputFingerprint === decision.fingerprint &&
    application?.applied === true;
  const matchesApplied = applied && application?.outputFingerprint === fingerprint;
  return {
    status: decision.status,
    stale: decision.fingerprint !== fingerprint && !matchesApplied,
    applied,
    applicationIssues:
      application && application.inputFingerprint === decision.fingerprint
        ? strings(application.issues)
        : [],
    model: decision.reviewer?.model || decision.reviewer?.name || "",
    reviews: history!.length,
  };
}

/** Legacy sidecars cite absolute paths from another machine; display them relative to the data dir. */
export function portableSource(source: string | undefined) {
  if (!source) return "";
  const match = /^(?:.*[\\/])?\.local[\\/]catalog-mvp[\\/](.+)$/.exec(source);
  return match ? match[1].replace(/\\/g, "/") : source;
}
const sheetPattern =
  /^review\/runs\/(\d{10,16}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/contact-sheets\/(covers-\d{3}\.webp)$/i;
/** Local URL for a contact sheet cited as evidence, or null when the source is anything else. */
export function contactSheetUrl(source: string | undefined) {
  const match = sheetPattern.exec(portableSource(source));
  return match
    ? `/api/local-catalog/review-sheet/${match[1]}/${match[2]}`
    : null;
}
export const contactSheetParts = (run: string, file: string) =>
  sheetPattern.test(`review/runs/${run}/contact-sheets/${file}`);

export const hostOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

export type StudioRow = {
  id: string;
  index: number;
  title: string;
  qid: string;
  search: string;
  readiness: string;
  job: string;
  mediaVersion: number;
  platforms: string[];
  year: number | null;
  galleryCount: number;
  hasCover: boolean;
  hasTrailer: boolean;
  coverOrientation: CoverShape;
  /** Cover URL with layout hints, ready for GameCover. */
  coverSrc: string;
  editionCount: number;
  /** The cover has a compression record (encoded by the worker or measured by the media pass). */
  compressed: boolean;
  language: SynopsisLanguage;
  /** Status per language in `synopses` ("original" for the collected text), null when absent. */
  synopses: Record<SynopsisLanguageCode, string | null>;
  gaps: string[];
  llm: DecisionState | null;
  revision: number;
};

export function buildRow(
  game: RawGame,
  index: number,
  job: string,
  history: Decision[] | undefined,
  auditReasons: string[] = [],
): StudioRow {
  const fingerprint = reviewFingerprint(game);
  const language = displayedLanguage(game);
  const gaps = gameGaps(game, language);
  const original = originalLanguage(game);
  const status = (code: SynopsisLanguageCode) =>
    code === original
      ? synopsisEntry(game, code)?.status === "rejected"
        ? "rejected"
        : "original"
      : synopsisEntry(game, code)?.status || null;
  for (const reason of auditReasons)
    if (reason === "trailer_identity_review" && !gaps.includes(reason))
      gaps.push(reason);
  return {
    id: game.id,
    index,
    title: String(game.title || game.id),
    qid: String(game.qid || ""),
    search: normalizeText(
      [game.title, game.qid, game.id, ...strings(game.aliases)].join(" "),
    ),
    readiness: String(game.readiness || "collected"),
    job,
    mediaVersion: Number(game.provenance?.mediaRefinement?.version || 0),
    platforms: strings(game.platforms),
    year: typeof game.release_year === "number" ? game.release_year : null,
    galleryCount: new Set(strings(game.screenshot_urls)).size,
    hasCover: Boolean(game.image_url),
    hasTrailer: Boolean(game.trailer_url),
    coverOrientation: coverShape(game),
    coverSrc: coverSrc(game, Number(game.revision || 0)),
    editionCount: editionList(game).length,
    compressed: storedCover(game).compression?.format === "webp",
    language,
    synopses: { "pt-BR": status("pt-BR"), en: status("en") },
    gaps,
    llm: decisionState(game, history, fingerprint),
    revision: Number(game.revision || 0),
  };
}

export type StudioFilters = {
  q: string;
  readiness: string;
  llm: string;
  gap: string;
  media: string;
  cover: string;
  trailer: string;
  bundle: string;
  compression: string;
  page: number;
};
const pick = (value: string | string[] | undefined, allowed?: readonly string[]) => {
  const text = typeof value === "string" ? value.slice(0, 120) : "";
  return !allowed || allowed.includes(text) ? text : "";
};
export const llmFilters = [
  "reviewed",
  "none",
  ...DECISION_STATUSES,
  "applied",
  "stale",
] as const;
export function parseFilters(
  params: Record<string, string | string[] | undefined>,
): StudioFilters {
  const page = Number(pick(params.page));
  return {
    q: pick(params.q),
    readiness: pick(params.readiness, ["ready", "review", "collected", "legacy"]),
    llm: pick(params.llm, llmFilters),
    gap: pick(params.gap, Object.keys(gapLabels)),
    media: pick(params.media, ["0", "1", "2", "3"]),
    cover: pick(params.cover, ["vertical", "horizontal", "square", "without-vertical"]),
    trailer: pick(params.trailer, ["present", "missing"]),
    bundle: pick(params.bundle, ["yes", "no"]),
    compression: pick(params.compression, ["compressed", "pending"]),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

export function filterRows(rows: StudioRow[], filters: StudioFilters) {
  const terms = normalizeText(filters.q).split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (terms.length && !terms.every((term) => row.search.includes(term)))
      return false;
    if (filters.readiness && row.readiness !== filters.readiness) return false;
    if (filters.media && row.mediaVersion !== Number(filters.media)) return false;
    if (["vertical", "horizontal", "square"].includes(filters.cover) && row.coverOrientation !== filters.cover) return false;
    // A paired release shows its edition covers; it is not waiting for a vertical one.
    if (filters.cover === "without-vertical" && (row.coverOrientation === "vertical" || row.editionCount >= 2)) return false;
    if (filters.trailer === "present" && !row.hasTrailer) return false;
    if (filters.trailer === "missing" && row.hasTrailer) return false;
    if (filters.bundle === "yes" && row.editionCount < 2) return false;
    if (filters.bundle === "no" && row.editionCount >= 2) return false;
    if (filters.compression === "compressed" && !row.compressed) return false;
    if (filters.compression === "pending" && row.compressed) return false;
    if (filters.gap && !row.gaps.includes(filters.gap)) return false;
    switch (filters.llm) {
      case "":
        return true;
      case "reviewed":
        return Boolean(row.llm);
      case "none":
        return !row.llm;
      case "applied":
        return Boolean(row.llm?.applied);
      case "stale":
        return Boolean(row.llm?.stale);
      default:
        return row.llm?.status === filters.llm;
    }
  });
}

export function filterHref(
  filters: Partial<StudioFilters>,
  base = "/mvp/games",
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value && !(key === "page" && value === 1)) query.set(key, String(value));
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}

export type LanguageCoverage = {
  total: number;
  collected: number;
  approvedRewrite: number;
  draft: number;
  rejected: number;
  missing: number;
  flagged: number;
};
/** Mirrors scripts/catalog-mvp/synopses.mjs coverage() (per-language counts for the dashboard). */
export function synopsisCoverage(games: RawGame[]) {
  const blank = (): LanguageCoverage => ({
    total: 0,
    collected: 0,
    approvedRewrite: 0,
    draft: 0,
    rejected: 0,
    missing: 0,
    flagged: 0,
  });
  const result = {
    games: games.length,
    withSynopsis: 0,
    legacy: 0,
    display: { "pt-BR": 0, en: 0, none: 0 } as Record<SynopsisLanguageCode | "none", number>,
    original: { "pt-BR": 0, en: 0 } as Record<SynopsisLanguageCode, number>,
    lowConfidenceDetection: 0,
    languages: { "pt-BR": blank(), en: blank() } as Record<SynopsisLanguageCode, LanguageCoverage>,
  };
  for (const game of games) {
    const display = displaySynopsis(game);
    if (!plain(game.synopses)) {
      if (filled(game.description)) result.legacy++;
      result.display.none += filled(game.description) ? 0 : 1;
      continue;
    }
    result.withSynopsis++;
    result.display[display.language || "none"]++;
    const original = originalLanguage(game);
    if (original) result.original[original]++;
    if (original && synopsisEntry(game, original)?.detection?.confidence === "low")
      result.lowConfidenceDetection++;
    for (const language of SYNOPSIS_LANGUAGES) {
      const entry = synopsisEntry(game, language);
      const bucket = result.languages[language];
      if (!entry) {
        bucket.missing++;
        continue;
      }
      bucket.total++;
      if (language === original)
        bucket[entry.status === "rejected" ? "rejected" : "collected"]++;
      else if (entry.status === "approved") bucket.approvedRewrite++;
      else if (entry.status === "draft" || entry.status === "rejected") bucket[entry.status]++;
      if (entry.llm?.flags?.length && entry.status === "draft") bucket.flagged++;
    }
  }
  return result;
}

export const percent = (part: number, total: number) =>
  total ? Math.round((part / total) * 1000) / 10 : 0;
