import { useGame, useGameRegistros } from '@clube-do-jogo/client';
import { gameActionLabels, gameHref, registroLabels, sortRegistros } from '@clube-do-jogo/domain';
import { RegistroRow } from '@/components/registros';
import type { RegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { ListSection } from '@/ui/list';
import { Screen } from '@/ui/screen';

export function GameRegistrosPage({ gameId }: { gameId: string }) {
  const { run, edit } = useGameActions();
  const game = useGame(gameId).data;
  const registros = useGameRegistros(gameId);
  const registroGame: RegistroGame | null = game ? { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null } : null;
  const add = () => registroGame && void run(registroGame, { id: 'add', label: gameActionLabels.add, primary: false, opensForm: true });
  return (
    <Screen title="Registros" subtitle={game?.title} back={gameHref(gameId)} trailing={<IconButton icon="plus" label={registroLabels.add} variant="tinted" onPress={add} />}>
      <QueryState query={registros} skeleton={<Skeleton className="h-[7.5rem] w-full rounded-card" />}>
        {({ registros: all }) =>
          all.length > 0 ? (
            <ListSection>
              {sortRegistros(all).map((registro) => (
                <RegistroRow key={registro.id} registro={registro} onOpen={() => registroGame && void edit(registroGame, registro)} />
              ))}
            </ListSection>
          ) : (
            <EmptyState icon="history" title="Nenhum registro deste jogo" action={<Button variant="tinted" icon="plus" title={registroLabels.add} onPress={add} />} />
          )
        }
      </QueryState>
    </Screen>
  );
}
