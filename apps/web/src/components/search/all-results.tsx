"use client";

import { Search } from "lucide-react";
import { useSearchAll } from "@clube-do-jogo/client";
import type { ExploreSearch } from "@clube-do-jogo/domain";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { useDesktop } from "@/hooks/use-desktop";
import { CatalogGames } from "./catalog-games";
import { CommunityLists, CommunityPeople } from "./community-results";
import type { SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { GamesSkeleton } from "./games-skeleton";
import { LoadFailure } from "./paged-results";

const GAMES = 4;
const DESKTOP_GAMES = 6;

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
  const games = useDesktop() ? DESKTOP_GAMES : GAMES;
  const found = query.data;
  if (!found && query.error)
    return <LoadFailure title="Não foi possível buscar" error={query.error} busy={query.isFetching} retry={query.refetch} />;
  if (!found) return <DelayedSkeleton loading fallback={<GamesSkeleton count={games} />} />;
  if (!found.games.items.length && !found.lists.items.length && !found.people.items.length)
    return <EmptyState icon={<Search />} title="Nada encontrado" message="Confira o nome ou busque por outra palavra." />;
  return (
    <div aria-busy={query.isPlaceholderData} className={query.isPlaceholderData ? "space-y-8 opacity-50" : "space-y-8"}>
      {found.games.items.length > 0 && (
        <Section title="Jogos" kind="jogos" onKind={onKind}>
          <CatalogGames games={found.games.items.slice(0, games)} />
        </Section>
      )}
      <CommunityMatches found={found} onKind={onKind} />
    </div>
  );
}
