"use client";

import { useMemo } from "react";
import { Megaphone } from "lucide-react";
import { useAnnouncedGames } from "@clube-do-jogo/client";
import { announcedEntry, type AnnouncedGame } from "@clube-do-jogo/domain";
import { GameCollection } from "@/components/game/game-card";
import { shelfEntry } from "@/components/game/shelf-entry";
import { CoverGrid } from "@/components/home/desktop/cover-grid";
import { shelfTile } from "@/components/home/desktop/shelf-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { GamesSkeleton } from "./games-skeleton";
import { PagedResults } from "./paged-results";
import { useCoverGrid } from "./use-cover-grid";

export function AnnouncedGames() {
  const query = useAnnouncedGames();
  return (
    <PagedResults
      query={query}
      errorTitle="Não foi possível carregar os anúncios"
      skeleton={<GamesSkeleton count={12} />}
      empty={<EmptyState compact icon={<Megaphone />} title="Nenhum anúncio recente" message="Os jogos anunciados nos últimos meses aparecem aqui." />}
    >
      {(items) => <AnnouncedCollection items={items} />}
    </PagedResults>
  );
}

function AnnouncedCollection({ items }: { items: readonly AnnouncedGame[] }) {
  const covers = useCoverGrid();
  const entries = useMemo(() => items.map((item) => shelfEntry(announcedEntry(item))), [items]);
  const tiles = useMemo(() => items.map((item) => ({ ...shelfTile(announcedEntry(item)), game: item.game })), [items]);
  return covers ? <CoverGrid tiles={tiles} /> : <GameCollection entries={entries} />;
}
