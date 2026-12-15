import { identityRoute } from "@/lib/api-route";
import { catalogDatabase, requestCatalogGame } from "@/lib/catalog";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { uuidPattern } from "@clube/catalog-contracts";
import { createFileCatalogRequests } from "@/lib/file-catalog";
import { localCatalogDirectory } from "@/lib/local-catalog";
import { localDevelopment } from "@/lib/local-preview";
const localRequests = createFileCatalogRequests(localCatalogDirectory());
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (localDevelopment() && process.env.CATALOG_SOURCE === "local-file") {
    if (id && !uuidPattern.test(id))
      return Response.json({ error: "Jogo inválido." }, { status: 400 });
    try {
      const rows = await localRequests({
        id: id || undefined,
        query: new URL(request.url).searchParams.get("q") || "",
      });
      return Response.json(
        id ? rows[0] || { error: "Jogo não permitido." } : rows,
        {
          status: id && !rows.length ? 404 : 200,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    } catch {
      return Response.json(
        { error: "Catálogo indisponível." },
        { status: 503 },
      );
    }
  }
  if (id) {
    if (!uuidPattern.test(id))
      return Response.json({ error: "Jogo inválido." }, { status: 400 });
    try {
      const { rows } = await (await catalogDatabase()).query(
        "SELECT i.id,i.title,CASE WHEN p.id IS NOT NULL THEN 'published' ELSE coalesce(j.state,'queued') END AS state FROM catalog_index i LEFT JOIN catalog_jobs j ON j.game_id=i.id LEFT JOIN published_games p ON p.id=i.id WHERE i.id=$1",
        [id],
      );
      return Response.json(rows[0] || { error: "Jogo não permitido." }, {
        status: rows.length ? 200 : 404,
        headers: { "Cache-Control": "no-store" },
      });
    } catch {
      return Response.json(
        { error: "Catálogo indisponível." },
        { status: 503 },
      );
    }
  }
  const q = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (q.length < 2 || q.length > 120) return Response.json([]);
  try {
    const { rows } = await (await catalogDatabase()).query(
      `SELECT i.id,i.title,coalesce(j.state,'queued') state FROM catalog_index i LEFT JOIN catalog_jobs j ON j.game_id=i.id LEFT JOIN published_games p ON p.id=i.id WHERE p.id IS NULL AND (i.title ILIKE $1 OR EXISTS(SELECT 1 FROM unnest(i.aliases) a WHERE a ILIKE $1)) ORDER BY i.priority DESC LIMIT 10`,
      [`%${q.replace(/[\\%_]/g, "\\$&")}%`],
    );
    return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Catálogo indisponível." }, { status: 503 });
  }
}
export const POST = identityRoute(async function POST(request: Request) {
  let id;
  try {
    ({ id } = await request.json());
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (typeof id !== "string" || !uuidPattern.test(id))
    return Response.json({ error: "Jogo inválido." }, { status: 400 });
  const claims = await getRequestClaims(await createClient());
  if (!claims)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  try {
    const state = await requestCatalogGame(id, claims.sub);
    return Response.json(
      { state },
      {
        status: state === "not_allowed" ? 404 : state === "queued" ? 202 : 200,
      },
    );
  } catch {
    return Response.json({ error: "Fila indisponível." }, { status: 503 });
  }
});
