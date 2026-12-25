"use client";

import { useMemo } from "react";
import { History, Plus } from "lucide-react";
import { gameActionLabels, registroLabels, sortRegistros } from "@clube-do-jogo/domain";
import { gameHref } from "@/lib/sections";
import { personal } from "@/components/diary/scope";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { RegistroRow } from "./registro-row";
import { useGameActions } from "./use-game-actions";
import { diaryGameOf, useGame, useGameRegistros } from "@clube-do-jogo/client";

export const GameRegistrosPage = personal(function GameRegistrosPage({ gameId }: { gameId: string }) {
  const { run, edit } = useGameActions();
  const game = useGame(gameId).data;
  const registros = useGameRegistros(gameId);
  const diaryGame = useMemo(() => (game ? diaryGameOf(game) : null), [game]);
  const add = () => diaryGame && void run(diaryGame, { id: "add", label: gameActionLabels.add, primary: false, opensForm: true });

  return (
    <Page width="md" className="space-y-4">
      <PageHeader
        title="Registros"
        subtitle={game?.title}
        back={gameHref(game ?? { id: gameId })}
        trailing={
          <IconButton label={registroLabels.add} variant="tinted" onClick={add}>
            <Plus />
          </IconButton>
        }
      />
      <QueryState query={registros} skeleton={<Skeleton className="h-[7.5rem] w-full rounded-card" />}>
        {({ registros: all }) =>
          all.length > 0 ? (
            <ul className="card divide-y divide-separator overflow-hidden">
              {sortRegistros(all).map((registro) => (
                <RegistroRow key={registro.id} registro={registro} onOpen={() => diaryGame && void edit(diaryGame, registro)} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<History />}
              title="Nenhum registro deste jogo"
              action={
                <Button variant="tinted" onClick={add}>
                  <Plus aria-hidden />
                  {registroLabels.add}
                </Button>
              }
            />
          )
        }
      </QueryState>
    </Page>
  );
});
