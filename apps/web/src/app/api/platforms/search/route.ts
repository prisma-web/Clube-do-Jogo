import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { platformCatalog as platforms } from "@/lib/catalog-taxonomy";
export async function GET(request: Request) {
  const db = await createClient();
  const claims = await getRequestClaims(db);
  if (!claims)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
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
