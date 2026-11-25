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
  kind: "exact" | "partial";
  source: "catalog" | "index";
};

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

export function mergeCommand(customGameId: string, catalogId: string) {
  return `npm run custom-games:merge -- --custom ${customGameId} --official ${catalogId}`;
}
