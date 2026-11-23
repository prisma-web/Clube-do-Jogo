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
};
export type TrailerProvenance = {
  url?: string;
  source?: string;
  discoverySource?: string;
  kind?: string;
  title?: string;
  channel?: string;
  official?: boolean;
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
  readiness?: string;
  revision?: number;
  priority?: number;
  issues?: string[];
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
  synopsis_not_ptbr: "Sinopse fora do pt-BR",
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

/** Mirrors scripts/catalog-mvp/review.mjs reviewSnapshot/reviewFingerprint exactly. */
export function reviewFingerprint(game: RawGame) {
  const snapshot = {
    id: game.id,
    qid: game.qid,
    title: game.title,
    aliases: game.aliases || [],
    platforms: game.platforms || [],
    releaseYear: game.release_year,
    description: game.description || "",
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

/** Same reasons as review.mjs auditGame, minus the trailer-title scoring (merged from audit.json). */
export function gameGaps(game: RawGame, language = synopsisLanguage(game.description)) {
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
  language: SynopsisLanguage;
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
  const language = synopsisLanguage(game.description);
  const gaps = gameGaps(game, language);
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
    language,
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
    readiness: pick(params.readiness, ["ready", "review", "collected"]),
    llm: pick(params.llm, llmFilters),
    gap: pick(params.gap, Object.keys(gapLabels)),
    media: pick(params.media, ["0", "1", "2", "3"]),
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

export const percent = (part: number, total: number) =>
  total ? Math.round((part / total) * 1000) / 10 : 0;
