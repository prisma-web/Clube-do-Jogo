import { normalizeSearchQuery } from "@clube-do-jogo/data";
import { platformCatalog as platforms } from "@clube-do-jogo/domain/catalog-taxonomy";
export async function GET(request: Request) {
  const q = normalizeSearchQuery(new URL(request.url).searchParams.get("q")).toLowerCase();
  return Response.json(
    platforms
      .filter((p) =>
        [p.name, p.abbreviation, ...p.aliases].some((name) =>
          name.toLowerCase().includes(q),
        ),
      )
      .map(({ id, name, abbreviation }) => ({
        id,
        name,
        abbreviation,
        igdb_platform_id: id,
      })),
  );
}
