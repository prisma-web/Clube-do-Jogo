import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import { createClient, createVisitorClient, getRequestClaims } from "@/lib/supabase/server";
import { readAnnouncedPage, readCatalogPage } from "@/lib/catalog-page";
import { catalogCacheControl, sharedCatalogVisitor } from "@/lib/public-catalog";
import type { DiscoverItem, DiscoverSource, Game } from "@/lib/types";
import {
  gamePlatformIds,
  genrePatterns,
  platformCatalog,
} from "@clube-do-jogo/domain/catalog-taxonomy";

const catalogSources = new Set<DiscoverSource>([
  "popular",
  "rated",
  "recent",
  "anticipated",
  "announced",
]);
const genreNames = new Map([
  [12, "role-playing"],
  [31, "adventure"],
  [32, "indie"],
  [8, "platform"],
  [9, "puzzle"],
  [15, "strategy"],
  [5, "shooter"],
]);

function integerParam(value: string | null) {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function matchesFilters(
  game: Game,
  query: string,
  genre?: number,
  platform?: number,
  year?: number,
) {
  const normalized = query.toLocaleLowerCase("pt-BR");
  if (
    normalized &&
    ![game.title, ...(game.genres || []), ...(game.platforms || [])].some(
      (value) => value.toLocaleLowerCase("pt-BR").includes(normalized),
    )
  )
    return false;
  if (genre) {
    const expected = genreNames.get(genre);
    if (
      expected &&
      !(game.genres || []).some((value) =>
        genrePatterns(expected).some((g) =>
          value.toLocaleLowerCase("en-US").includes(g),
        ),
      )
    )
      return false;
  }
  if (platform && !gamePlatformIds(game).includes(platform)) return false;
  if (year && game.release_year !== year) return false;
  return true;
}

export const GET = identityRoute(async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawSource = searchParams.get("source") as DiscoverSource | null;
  const source: DiscoverSource =
    rawSource && [...catalogSources, "friends", "ranking"].includes(rawSource)
      ? rawSource
      : "popular";
  const query = searchParams.get("q")?.trim() || "";
  const genre = integerParam(searchParams.get("genre"));
  const platform = integerParam(searchParams.get("platform"));
  const year = integerParam(searchParams.get("year"));
  const offset = Math.max(0, Number(searchParams.get("offset")) || 0);
  const limit = Math.max(
    1,
    Math.min(40, Number(searchParams.get("limit")) || 24),
  );
  try {
    const visitor = sharedCatalogVisitor(request);
    const supabase = visitor ? createVisitorClient() : await createClient();
    const requestClaims = visitor ? Promise.resolve(null) : getRequestClaims(supabase);

    if (source === "announced") {
      const page = await readAnnouncedPage({ offset, limit }, requestClaims.then(Boolean));
      return NextResponse.json(
        {
          items: page.items.map(({ game, announcement }) => ({ game, announcement }) satisfies DiscoverItem),
          hasMore: page.hasMore,
        },
        { headers: { "Cache-Control": catalogCacheControl(visitor) } },
      );
    }

    if (catalogSources.has(source)) {
      const page = await readCatalogPage(
        query,
        {
          sort: source,
          offset,
          limit,
          genre: genre ? genreNames.get(genre) : undefined,
          platform: platform
            ? platformCatalog.find((p) => p.id === platform)?.name
            : undefined,
          year,
        },
        requestClaims.then(Boolean),
      );
      return NextResponse.json(
        {
          items: page.items.map((game) => ({ game }) satisfies DiscoverItem),
          hasMore: page.hasMore,
        },
        { headers: { "Cache-Control": catalogCacheControl(visitor) } },
      );
    }

    const claims = await requestClaims;
    if (!claims)
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    const clubId = searchParams.get("club_id");
    if (!clubId) return NextResponse.json({ items: [], hasMore: false });
    const userId = claims.sub;
    if (source === "friends") {
      const { data: members, error: membersError } = await supabase
        .from("club_memberships")
        .select("user_id")
        .eq("club_id", clubId)
        .eq("status", "active");
      if (membersError) throw membersError;
      const memberIds = (members || []).map((m) => m.user_id as string);
      if (!memberIds.includes(userId))
        return NextResponse.json(
          { error: "Clube indisponível." },
          { status: 403 },
        );
      const otherIds = memberIds.filter((id) => id !== userId);
      if (!otherIds.length)
        return NextResponse.json({ items: [], hasMore: false });
      const [
        { data: backlog, error: backlogError },
        { data: favorites, error: favoritesError },
        { data: profiles, error: profilesError },
      ] = await Promise.all([
        supabase
          .from("backlogs")
          .select("created_at, user_id, games (*)")
          .in("user_id", otherIds)
          .order("created_at", { ascending: false })
          .limit(300),
        supabase
          .from("favorite_games")
          .select("created_at, user_id, games (*)")
          .in("user_id", otherIds)
          .order("created_at", { ascending: false })
          .limit(300),
        supabase.from("profiles").select("id, name").in("id", otherIds),
      ]);
      if (backlogError) throw backlogError;
      if (favoritesError) throw favoritesError;
      if (profilesError) throw profilesError;
      const rows = [
        ...(backlog || []),
        ...(favorites || []),
      ] as unknown as Array<{
        created_at: string;
        user_id: string;
        games: Game | null;
      }>;
      const names = new Map(
        (profiles || []).map((profile) => [
          profile.id,
          profile.name || "Membro",
        ]),
      );
      const grouped = new Map<
        string,
        { game: Game; userIds: Set<string>; addedAt: string }
      >();
      rows.forEach((row) => {
        if (!row.games) return;
        const current = grouped.get(row.games.id) || {
          game: row.games,
          userIds: new Set<string>(),
          addedAt: row.created_at,
        };
        current.userIds.add(row.user_id);
        if (row.created_at > current.addedAt) current.addedAt = row.created_at;
        grouped.set(row.games.id, current);
      });
      const items = Array.from(grouped.values())
        .filter((item) =>
          matchesFilters(item.game, query, genre, platform, year),
        )
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
        .map(
          (item) =>
            ({
              game: item.game,
              activityCount: item.userIds.size,
              people: Array.from(item.userIds).map(
                (id) => names.get(id) || "Membro",
              ),
              addedAt: item.addedAt,
            }) satisfies DiscoverItem,
        );
      return NextResponse.json(
        {
          items: items.slice(offset, offset + limit),
          hasMore: items.length > offset + limit,
        },
        { headers: { "Cache-Control": catalogCacheControl(false) } },
      );
    }

    const month = searchParams.get("month") || "";
    let votesQuery = supabase
      .from("votes")
      .select("created_at, user_id, games (*)")
      .eq("club_id", clubId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (month) votesQuery = votesQuery.eq("vote_month", month);
    const [{ data: membership, error: membershipError }, { data: votes, error }] =
      await Promise.all([
        supabase
          .from("club_memberships")
          .select("club_id")
          .eq("club_id", clubId)
          .eq("user_id", userId)
          .eq("status", "active")
          .maybeSingle(),
        votesQuery,
      ]);
    if (membershipError) throw membershipError;
    if (!membership)
      return NextResponse.json(
        { error: "Clube indisponível." },
        { status: 403 },
      );
    if (error) throw error;
    const rows = (votes || []) as unknown as Array<{
      created_at: string;
      user_id: string;
      games: Game;
    }>;
    const grouped = new Map<
      string,
      { game: Game; userIds: Set<string>; addedAt: string }
    >();
    rows.forEach((row) => {
      const current = grouped.get(row.games.id) || {
        game: row.games,
        userIds: new Set<string>(),
        addedAt: row.created_at,
      };
      current.userIds.add(row.user_id);
      if (row.created_at < current.addedAt) current.addedAt = row.created_at;
      grouped.set(row.games.id, current);
    });
    const items = Array.from(grouped.values())
      .filter((item) => matchesFilters(item.game, query, genre, platform, year))
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      .map(
        (item) =>
          ({
            game: item.game,
            activityCount: item.userIds.size,
            addedAt: item.addedAt,
          }) satisfies DiscoverItem,
      );
    return NextResponse.json(
      {
        items: items.slice(offset, offset + limit),
        hasMore: items.length > offset + limit,
      },
      { headers: { "Cache-Control": catalogCacheControl(false) } },
    );
  } catch (error) {
    console.error("Erro ao explorar jogos:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar os jogos." },
      { status: 503 },
    );
  }
});
