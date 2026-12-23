import { searchLists } from "@clube-do-jogo/data";
import { communitySearchRoute, wholeNumber } from "@/lib/community-search";
import { searchVisitorLists, type VisitorListSearch } from "@/lib/visitor-community";

const LARGEST_FILTER = 9999;

function listSearch(base: Pick<VisitorListSearch, "search" | "offset" | "limit">, params: URLSearchParams): VisitorListSearch | null {
  const genre = wholeNumber(params.get("genre"), LARGEST_FILTER);
  const year = wholeNumber(params.get("year"), LARGEST_FILTER);
  const sort = params.get("sort") ?? "recent";
  if (genre === null || year === null || (sort !== "recent" && sort !== "size")) return null;
  return { ...base, genre, year, sort };
}

export const GET = communitySearchRoute(
  listSearch,
  searchVisitorLists,
  (db, { year, ...query }) => searchLists(db, { ...query, yearFrom: year, yearTo: year }),
  "Não foi possível carregar as listas.",
);
