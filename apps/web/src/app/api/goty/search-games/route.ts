import {
  GOTY_2026_CURATED_CATALOG,
  evaluateCatalogGotyEligibility,
  type GotySearchGameResult,
} from "@clube-do-jogo/domain";
import type { CatalogGame } from "@clube/catalog-contracts";
import { catalog } from "@/lib/catalog";
import { projectCatalogGames } from "@/lib/catalog-projection";
import { createClient, getRequestClaims } from "@/lib/supabase/server";

// Seu GOTY picker: games from the club catalog (the same source as Explorar and the voting
// search), 2026 releases unless `includeAllYears`. Every result is projected into public.games
// so a pick keeps its game id. Without the catalog (unavailable), the curated 2026 list keeps the
// picker usable; those picks store only the title and cover.

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

function curated(query: string, limit: number): GotySearchGameResult[] {
  const needle = normalize(query);
  return GOTY_2026_CURATED_CATALOG.filter(
    (game) =>
      !needle ||
      normalize(game.title).includes(needle) ||
      (game.genres || []).some((genre) => normalize(genre).includes(needle)),
  ).slice(0, limit);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = (params.get("q") || "").trim().slice(0, 120);
  const includeAllYears = params.get("includeAllYears") === "true";
  const limit = Math.max(1, Math.min(30, Number(params.get("limit")) || 18));
  const supabase = await createClient();
  if (!(await getRequestClaims(supabase)))
    return Response.json({ error: "Entre na sua conta para continuar." }, { status: 401 });

  let found: CatalogGame[];
  try {
    found = await catalog.search(query, { limit, year: includeAllYears ? undefined : 2026 });
  } catch {
    return Response.json(
      { items: curated(query, limit), source: "curated", only2026: !includeAllYears },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const verdicts = new Map(
    found.map((game) => [
      game.title,
      evaluateCatalogGotyEligibility({ releaseYear: game.release_year, gameType: game.details?.gameType }),
    ]),
  );
  let projected;
  try {
    projected = await projectCatalogGames(found);
  } catch {
    return Response.json({ error: "Catálogo temporariamente indisponível." }, { status: 503 });
  }
  const items: GotySearchGameResult[] = projected
    .map((game) => {
      const verdict =
        verdicts.get(game.title) ?? evaluateCatalogGotyEligibility({ releaseYear: game.release_year ?? null });
      return {
        ...game,
        release_eligibility: verdict.eligible ? verdict.eligibility : includeAllYears ? "manual_override" : "ineligible",
        effective_release_year: verdict.effectiveYear,
        effective_release_date: verdict.effectiveYear ? String(verdict.effectiveYear) : null,
        eligibility_label: verdict.label,
        is_eligible_2026: verdict.eligible,
      } satisfies GotySearchGameResult;
    })
    .filter((game) => includeAllYears || game.is_eligible_2026);
  return Response.json(
    { items, source: "catalog", only2026: !includeAllYears },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
