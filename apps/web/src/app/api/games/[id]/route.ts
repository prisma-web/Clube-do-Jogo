import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { catalog } from "@/lib/catalog";
import { projectCatalogGames } from "@/lib/catalog-projection";
import { resolveCatalogGame } from "@/lib/game-resolution";
import { uuidPattern } from "@clube/catalog-contracts";
import type { Game } from "@/lib/types";
import { readLocalCatalog } from "@/lib/local-catalog";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.CATALOG_SOURCE !== "local-file" ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
      request.headers.get("host") || "",
    )
  )
    return new Response(null, { status: 404 });
  const { id } = await params;
  if (!uuidPattern.test(id))
    return Response.json({ error: "Jogo inválido." }, { status: 400 });
  const db = await createClient();
  const claims = await getRequestClaims(db);
  if (!claims)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  try {
    const result = await resolveCatalogGame(id, {
      existing: async (gameId) => {
        const { data, error } = await db
          .from("games")
          .select("*")
          .eq("id", gameId)
          .maybeSingle();
        if (error) throw error;
        return data as Game | null;
      },
      canonicalId: async (gameId) => {
        const { data, error } = await db
          .from("catalog_game_links")
          .select("catalog_id")
          .eq("game_id", gameId)
          .maybeSingle();
        if (error) throw error;
        return data?.catalog_id || null;
      },
      catalog: (gameId) => catalog.get(gameId),
      project: async (game) => (await projectCatalogGames([game]))[0] || null,
      reportFailure: () =>
        console.warn(
          JSON.stringify({
            event: "local_catalog_refresh_unavailable",
            gameId: id,
          }),
        ),
    });
    if (result.state === "ready") {
      const credits: NonNullable<Game["catalog_credits"]> = [];
      try {
        const record = (await readLocalCatalog()).games.find(
          (g) => g.id === result.game.id,
        );
        const provenance = record?.provenance as
          | Record<string, { source?: string; url?: string; license?: string }>
          | undefined;
        for (const [key, field] of [
          ["synopsis", "Sinopse"],
          ["cover", "Imagem"],
        ] as const) {
          const evidence = provenance?.[key];
          const raw = evidence?.source || evidence?.url;
          if (!raw) continue;
          const url = new URL(raw);
          if (url.protocol !== "https:" || url.username || url.password)
            continue;
          credits.push({
            field,
            url: url.href,
            label: url.hostname.replace(/^www\./, ""),
            ...(key === "synopsis" && evidence?.license === "CC BY-SA 4.0"
              ? { license: evidence.license }
              : {}),
          });
        }
      } catch {
        /* A temporary source outage must not hide the persisted game. */
      }
      return Response.json(
        { ...result.game, catalog_credits: credits },
        {
          headers: {
            "Cache-Control": "private, no-store",
            "X-Catalog-Refresh": result.stale ? "retained" : "current",
          },
        },
      );
    }
    return Response.json(
      {
        error:
          result.state === "not_found"
            ? "Jogo não encontrado."
            : "Jogo temporariamente indisponível.",
      },
      {
        status:
          result.state === "not_found"
            ? 404
            : result.state === "identity_conflict"
              ? 409
              : 503,
      },
    );
  } catch {
    return Response.json(
      { error: "Jogo temporariamente indisponível." },
      { status: 503 },
    );
  }
}
