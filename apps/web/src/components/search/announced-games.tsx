"use client";

import { useMemo } from "react";
import { Megaphone } from "lucide-react";
import { useAnnouncedGames } from "@clube-do-jogo/client";
import { announcedEntry, type AnnouncedGame } from "@clube-do-jogo/domain";
import { GameCollection, GameCollectionSkeleton } from "@/components/game/game-card";
import { shelfEntry } from "@/components/game/shelf-entry";
import { EmptyState } from "@/components/ui/empty-state";
import { PagedResults } from "./paged-results";

export function AnnouncedGames() {
  const query = useAnnouncedGames();
  return (
    <PagedResults
      query={query}
      errorTitle="Não foi possível carregar os anúncios"
      skeleton={<GameCollectionSkeleton count={12} />}
      empty={<EmptyState compact icon={<Megaphone />} title="Nenhum anúncio recente" message="Os jogos anunciados nos últimos meses aparecem aqui." />}
    >
      {(items) => <AnnouncedCollection items={items} />}
    </PagedResults>
  );
}

function AnnouncedCollection({ items }: { items: readonly AnnouncedGame[] }) {
  const entries = useMemo(() => items.map((item) => shelfEntry(announcedEntry(item))), [items]);
  return <GameCollection entries={entries} />;
}
