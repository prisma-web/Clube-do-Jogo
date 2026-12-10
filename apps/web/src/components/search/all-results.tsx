"use client";

import { Search } from "lucide-react";
import { isSearchableQuery, queryKeys } from "@clube-do-jogo/data";
import type { ExplorePage, ExploreSearch } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { GameCollectionSkeleton } from "@/components/game/game-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { CatalogGames, readGamesPage } from "./catalog-games";
import { CommunityLists, CommunityPeople } from "./community-results";
import type { SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { LoadFailure } from "./paged-results";

const GAMES = 4;
const OTHERS = 4;

const nothing = <T,>(): ExplorePage<T> => ({ items: [], hasMore: false });

export function useSearchAll(search: string, enabled = true) {
  const { dataClient, isDemo, user } = useApp();
  const withPeople = !isDemo && Boolean(search || user);
  return useStaleQuery<ExploreSearch>(
    queryKeys.searchAll(withPeople, search),
    async () => {
      if (!isDemo && isSearchableQuery(search)) return dataClient.explore.searchAll(search);
      const [games, lists, people] = await Promise.all([
        readGamesPage({ search, source: "recent", genre: "", platform: "", year: "" }, { isDemo, limit: GAMES }),
        isDemo ? nothing<never>() : dataClient.explore.searchLists({ search, limit: OTHERS }).catch(() => nothing<never>()),
        withPeople ? dataClient.explore.searchPeople({ search, sort: search ? undefined : "suggested", limit: OTHERS }).catch(() => nothing<never>()) : nothing<never>(),
      ]);
      return { games, lists, people };
    },
    enabled,
    { keepPrevious: true },
  );
}

function Section({ title, kind, onKind, children }: { title: string; kind: SearchKind; onKind: (kind: SearchKind) => void; children: React.ReactNode }) {
  const all = kind === "jogos" ? "Ver todos" : "Ver todas";
  return (
    <section className="space-y-3">
      <SectionHeader
        title={title}
        action={
          <Button variant="plain" size="sm" aria-label={`${all}: ${title}`} onClick={() => onKind(kind)} className="hit">
            {all}
          </Button>
        }
      />
      {children}
    </section>
  );
}

export function CommunityMatches({ found, onKind }: { found: Pick<ExploreSearch, "lists" | "people">; onKind: (kind: SearchKind) => void }) {
  return (
    <>
      {found.lists.items.length > 0 && (
        <Section title="Listas" kind="listas" onKind={onKind}>
          <CommunityLists lists={found.lists.items} />
        </Section>
      )}
      {found.people.items.length > 0 && (
        <Section title="Pessoas" kind="pessoas" onKind={onKind}>
          <CommunityPeople people={found.people.items} />
        </Section>
      )}
    </>
  );
}

export function AllResults({ search, onKind }: { search: string; onKind: (kind: SearchKind) => void }) {
  const query = useSearchAll(search);
  const found = query.data;
  if (query.status === "error")
    return <LoadFailure title="Não foi possível buscar" error={query.error} busy={query.isRefreshing} retry={query.refresh} />;
  if (!found) return <DelayedSkeleton loading fallback={<GameCollectionSkeleton count={GAMES} />} />;
  if (!found.games.items.length && !found.lists.items.length && !found.people.items.length)
    return <EmptyState icon={<Search />} title="Nada encontrado" message="Confira o nome ou busque por outra palavra." />;
  return (
    <div aria-busy={query.isPlaceholder} className={query.isPlaceholder ? "space-y-8 opacity-50" : "space-y-8"}>
      {found.games.items.length > 0 && (
        <Section title="Jogos" kind="jogos" onKind={onKind}>
          <CatalogGames games={found.games.items.slice(0, GAMES)} />
        </Section>
      )}
      <CommunityMatches found={found} onKind={onKind} />
    </div>
  );
}
