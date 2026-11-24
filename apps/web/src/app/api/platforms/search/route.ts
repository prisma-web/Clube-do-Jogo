import { platformCatalog as platforms } from "@/lib/catalog-taxonomy";
// A fixed list: open to everyone (signed out, the proxy limits it per address).
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") || "").toLowerCase();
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
