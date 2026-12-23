import { searchPeople } from "@clube-do-jogo/data";
import { communitySearchRoute } from "@/lib/community-search";
import { searchVisitorPeople } from "@/lib/visitor-community";

export const GET = communitySearchRoute(
  (base) => base,
  ({ search, ...range }) => searchVisitorPeople(search, range),
  searchPeople,
  "Não foi possível carregar as pessoas.",
);
