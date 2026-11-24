// Pure model of "Pedidos dos clubes": the club custom games the catalog does not have yet
// (docs/custom-games.md). Imported by the studio page and by `node --test`.
//
// Input: club-requests.json, written by `npm run custom-games:export` from the app database
// (custom_game_suggestions(), one row per normalized title across clubs). Each request is matched
// against the local catalog (published records) and the priority index (known titles not collected
// yet) by normalized title or alias: the first is a merge candidate, the second a collection target.

export type ClubRequest = {
  titleKey: string;
  title: string;
  releaseYear: number | null;
  platforms: string[];
  description: string | null;
  clubs: number;
  cycles: number;
  people: number;
  votes: number;
  demand: number;
  customGameIds: string[];
  firstRequestedAt: string | null;
  lastRequestedAt: string | null;
};
export type ClubRequestsFile = { exportedAt: string | null; requests: ClubRequest[] };
export type CatalogIdentity = { id: string; title: string; aliases?: string[]; releaseYear?: number | null };
export type RequestMatch = {
  id: string;
  title: string;
  releaseYear: number | null;
  /** exact: same normalized title or alias; partial: one contains the other. */
  kind: "exact" | "partial";
  /** catalog: a published record (merge candidate); index: known but not collected yet. */
  source: "catalog" | "index";
};

/** Lower case, no accents, letters and digits only, single spaces (domain/search.ts normalizeSearch). */
export function normalizeTitle(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const str = (value: unknown) => (typeof value === "string" ? value : "");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the export (snake_case rows from SQL); drops malformed rows instead of failing the page. */
export function parseClubRequests(value: unknown): ClubRequestsFile {
  const root = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const rows = Array.isArray(root.requests) ? root.requests : [];
  const requests: ClubRequest[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const title = str(row.title).trim();
    const ids = Array.isArray(row.custom_game_ids) ? row.custom_game_ids.filter((id): id is string => typeof id === "string" && uuid.test(id)) : [];
    if (!title || !ids.length) continue;
    requests.push({
      titleKey: str(row.title_key) || normalizeTitle(title),
      title,
      releaseYear: Number.isInteger(row.release_year) ? (row.release_year as number) : null,
      platforms: Array.isArray(row.platforms) ? row.platforms.filter((p): p is string => typeof p === "string") : [],
      description: str(row.description) || null,
      clubs: num(row.clubs),
      cycles: num(row.cycles),
      people: num(row.people),
      votes: num(row.votes),
      demand: num(row.demand),
      customGameIds: ids,
      firstRequestedAt: str(row.first_requested_at) || null,
      lastRequestedAt: str(row.last_requested_at) || null,
    });
  }
  requests.sort((a, b) => b.demand - a.demand || a.title.localeCompare(b.title, "pt-BR"));
  return { exportedAt: str(root.exported_at) || null, requests };
}

/**
 * Catalog records that may be the requested game, best first: exact title/alias matches, then
 * containment (at least 4 characters, so "Ys" does not match everything); the same release year
 * ranks a candidate higher. Published records come before index-only ones.
 */
export function matchRequest(
  request: Pick<ClubRequest, "title" | "releaseYear">,
  catalog: readonly CatalogIdentity[],
  index: readonly CatalogIdentity[] = [],
  limit = 3,
): RequestMatch[] {
  const wanted = normalizeTitle(request.title);
  if (!wanted) return [];
  const found = new Map<string, RequestMatch & { score: number }>();
  for (const [source, rows] of [["catalog", catalog], ["index", index]] as const) {
    for (const row of rows) {
      if (found.has(row.id)) continue;
      const names = [row.title, ...(row.aliases || [])].map(normalizeTitle).filter(Boolean);
      const exact = names.includes(wanted);
      const partial =
        !exact && wanted.length >= 4 && names.some((name) => name.length >= 4 && (name.includes(wanted) || wanted.includes(name)));
      if (!exact && !partial) continue;
      const year = row.releaseYear ?? null;
      const score =
        (source === "catalog" ? 4 : 0) + (exact ? 2 : 0) + (request.releaseYear && year === request.releaseYear ? 1 : 0);
      found.set(row.id, { id: row.id, title: row.title, releaseYear: year, kind: exact ? "exact" : "partial", source, score });
    }
  }
  return [...found.values()]
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "pt-BR"))
    .slice(0, limit)
    .map(({ id, title, releaseYear, kind, source }) => ({ id, title, releaseYear, kind, source }));
}

/** The command that replaces the club's custom game with the catalog record (dry run first). */
export function mergeCommand(customGameId: string, catalogId: string) {
  return `npm run custom-games:merge -- --custom ${customGameId} --official ${catalogId}`;
}
