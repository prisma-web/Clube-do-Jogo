"use client";

import { useMemo } from "react";
import { History, Plus } from "lucide-react";
import { gameActionLabels, registroLabels, sortRegistros } from "@clube-do-jogo/domain";
import { gameHref } from "@/lib/sections";
import { personal, useDiary } from "@/components/diary/scope";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { fetchGame } from "@/lib/data";
import { RegistroRow } from "./registro-row";
import { useGameActions } from "./use-game-actions";
import { useGameRegistros } from "./use-registros";
import { queryKeys } from "@clube-do-jogo/data";

export const GameRegistrosPage = personal(function GameRegistrosPage({ gameId }: { gameId: string }) {
  const { supabase, isDemo } = useDiary();
  const { run, edit } = useGameActions();
  const game = useStaleQuery(queryKeys.game(gameId), () => fetchGame(supabase, gameId, isDemo)).data;
  const registros = useGameRegistros(gameId);
  const diaryGame = useMemo(
    () =>
      game
        ? { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null }
        : null,
    [game],
  );
  const add = () => diaryGame && void run(diaryGame, { id: "add", label: gameActionLabels.add, primary: false, opensForm: true });

  return (
    <Page width="md" className="space-y-4">
      <PageHeader
        title="Registros"
        subtitle={game?.title}
        back={gameHref(gameId)}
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
