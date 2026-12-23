import { COMMUNITY_MAX_PAGE_SIZE, COMMUNITY_PAGE_SIZE, normalizeSearchQuery, type ApiSearchParams, type DatabasePort } from "@clube-do-jogo/data";
import type { ExplorePage } from "@clube-do-jogo/domain";
import { contractJson, identityRoute } from "./api-route";
import { WorkerKeysUnavailableError } from "./request-identity";
import { visitorOnCloudflare } from "./request-user";
import { createClient } from "./supabase/server";
import type { PageRange } from "./visitor-community";

type Section = "exploreLists" | "explorePeople";

const LONGEST_SEARCH = 120;
const FURTHEST_OFFSET = 10_000;
const PRIVATE = { headers: { "Cache-Control": "private, no-store" } };

export function wholeNumber(value: string | null, most: number): number | undefined | null {
  if (value === null) return undefined;
  return /^\d{1,6}$/.test(value) && Number(value) <= most ? Number(value) : null;
}

function baseQuery(params: ApiSearchParams<"explorePeople">): (PageRange & { search: string }) | null {
  const search = normalizeSearchQuery(params.get("q"));
  const offset = wholeNumber(params.get("offset"), FURTHEST_OFFSET);
  const limit = wholeNumber(params.get("limit"), COMMUNITY_MAX_PAGE_SIZE);
  if (search.length > LONGEST_SEARCH || offset === null || limit === null || limit === 0) return null;
  return { search, offset: offset ?? 0, limit: limit ?? COMMUNITY_PAGE_SIZE };
}

export function communitySearchRoute<T, Query extends PageRange>(
  parse: (base: PageRange & { search: string }, params: URLSearchParams) => Query | null,
  readCopy: (query: Query) => Promise<ExplorePage<T> | null>,
  read: (db: DatabasePort, query: Query) => Promise<ExplorePage<T>>,
  failure: string,
) {
  const json = contractJson<Section>();
  return identityRoute(async (request: Request) => {
    const params = new URL(request.url).searchParams;
    const base = baseQuery(params);
    const query = base && parse(base, params);
    if (!query) return json({ error: "Pedido inválido." }, { status: 400, ...PRIVATE });
    try {
      const page = (await visitorOnCloudflare()) ? await readCopy(query) : await read(await createClient(), query);
      if (page) return json(page as ExplorePage<never>, PRIVATE);
    } catch (error) {
      if (error instanceof WorkerKeysUnavailableError) throw error;
      console.error(failure, error);
    }
    return json({ error: failure }, { status: 503, ...PRIVATE });
  });
}
