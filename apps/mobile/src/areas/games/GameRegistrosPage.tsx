import { useCallback, useMemo } from 'react';
import { useGame, useGameRegistros } from '@clube-do-jogo/client';
import { gameActionLabels, gameHref, registroLabels, sortRegistros, type GameLog } from '@clube-do-jogo/domain';
import { RegistroRow } from '@/components/registros';
import type { RegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { Button, IconButton } from '@/ui/button';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { ScreenList } from '@/ui/screen';

type RegistroItem = { registro: GameLog; first: boolean; last: boolean };

const registroKey = (item: RegistroItem) => item.registro.id;

export function GameRegistrosPage({ gameId }: { gameId: string }) {
  const { run, edit } = useGameActions();
  const game = useGame(gameId).data;
  const registros = useGameRegistros(gameId);
  const registroGame = useMemo<RegistroGame | null>(() => (game ? { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null } : null), [game]);
  const add = () => registroGame && void run(registroGame, { id: 'add', label: gameActionLabels.add, primary: false, opensForm: true });
  const all = registros.data?.registros;
  const items = useMemo<RegistroItem[]>(() => sortRegistros(all ?? []).map((registro, at, sorted) => ({ registro, first: at === 0, last: at === sorted.length - 1 })), [all]);
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const render = useCallback(
    ({ item }: { item: RegistroItem }) => (
      <CardRow look={{ color, radius, edge }} first={item.first} last={item.last}>
        <RegistroRow registro={item.registro} onOpen={() => registroGame && void edit(registroGame, item.registro)} />
      </CardRow>
    ),
    [color, radius, edge, registroGame, edit],
  );
  const nothing = <EmptyState icon="history" title="Nenhum registro deste jogo" action={<Button variant="tinted" icon="plus" title={registroLabels.add} onPress={add} />} />;
  return (
    <ScreenList
      bar={{ title: 'Registros', subtitle: game?.title, back: gameHref(game ?? { id: gameId }), trailing: <IconButton icon="plus" label={registroLabels.add} variant="tinted" onPress={add} /> }}
      data={items}
      renderItem={render}
      keyExtractor={registroKey}
      ListEmptyComponent={
        <QueryState query={registros} skeleton={<Skeleton className="h-[7.5rem] w-full rounded-card" />}>
          {() => nothing}
        </QueryState>
      }
    />
  );
}
