"use client";

import { NotebookPen } from "lucide-react";
import { personal } from "@/components/diary/scope";
import { GameCollection, GameCollectionSkeleton } from "@/components/game/game-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { formatAgo } from "@clube-do-jogo/domain";
import { useNotedGames } from "./use-library";

export const LibraryNotes = personal(function LibraryNotes() {
  const noted = useNotedGames();
  return (
    <Page width="lg">
      <PageHeader title="Anotações" back="/biblioteca" />
      <QueryState
        query={noted}
        skeleton={<GameCollectionSkeleton />}
        empty={
          <EmptyState
            icon={<NotebookPen />}
            title="Nenhuma anotação ainda"
            message="Abra um jogo e escreva enquanto joga."
            action={
              <ButtonLink href="/biblioteca/jogos" variant="tinted">
                Ver meus jogos
              </ButtonLink>
            }
          />
        }
      >
        {(games) => (
          <GameCollection
            view="list"
            showStatus={false}
            entries={games.map(({ game, count, latest }) => ({
              game,
              href: `/jogos/${game.id}/anotacoes`,
              hideYear: true,
              meta: (
                <>
                  <span className="tabular">
                    {count} {count === 1 ? "anotação" : "anotações"}
                  </span>
                  <span className="tabular truncate">{formatAgo(latest)}</span>
                </>
              ),
            }))}
          />
        )}
      </QueryState>
    </Page>
  );
});
