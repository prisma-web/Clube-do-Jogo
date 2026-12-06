import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isFavoriteHidden } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { useArrangeFavorites, useFavorites } from '@/state/diary-queries';
import { spacing, themedStyles, useThemeColors } from '@/theme';
import { SortableGames, useGameRowStyles } from './SortableGames';
import { useFreshRead } from './use-fresh-read';
import type { VitrineGame } from './VitrineBand';

const signatureOf = (games: readonly VitrineGame[], hidden: ReadonlySet<string>) =>
  games.map(game => `${game.id}:${hidden.has(game.id)}`).join('|');

export function FavoritesSheet({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const rowStyles = useGameRowStyles();
  const colors = useThemeColors();
  const arrange = useArrangeFavorites();
  const favorites = useFavorites();
  const [games, setGames] = useState<VitrineGame[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [initial, setInitial] = useState('');
  const [dragging, setDragging] = useState(false);
  const ids = games.map(game => game.id);
  const dirty = signatureOf(games, hidden) !== initial;
  const fresh = useFreshRead(async () => {
    const { data, isSuccess } = await favorites.refetch();
    if (!isSuccess) return false;
    const stored = data.map(entry => entry.game);
    const concealed = new Set(data.filter(isFavoriteHidden).map(entry => entry.game.id));
    setGames(stored);
    setHidden(concealed);
    setInitial(signatureOf(stored, concealed));
    return true;
  });

  function toggle(id: string) {
    setHidden(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <Sheet
      visible
      title="Favoritos do perfil"
      description="Todos aparecem no seu perfil. Toque no olho para esconder um jogo."
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button
          label="Salvar favoritos"
          disabled={!dirty}
          loading={arrange.isPending}
          onPress={() => arrange.mutate(
            { shown: ids.filter(id => !hidden.has(id)), hidden: ids.filter(id => hidden.has(id)) },
            { onSuccess: onClose },
          )}
        />
      }
    >
      <SheetScrollView contentContainerStyle={styles.content} scrollEnabled={!dragging}>
        {fresh.failed ? <ErrorState message="Não foi possível carregar seus favoritos. Confira sua conexão." onRetry={fresh.retry} /> : null}
        {!fresh.ready && !fresh.failed ? <LoadingState /> : null}
        {arrange.error ? <Text style={styles.error}>{arrange.error.message}</Text> : null}
        <SortableGames
          games={games}
          dimmed={hidden}
          opensGames
          onReorder={order => setGames(order.flatMap(id => games.find(game => game.id === id) ?? []))}
          onDragging={setDragging}
          renderAction={game => {
            const shown = !hidden.has(game.id);
            return (
              <Pressable
                onPress={() => toggle(game.id)}
                accessibilityRole="switch"
                accessibilityLabel={`Mostrar ${game.title} no perfil`}
                accessibilityState={{ checked: shown }}
                style={rowStyles.action}
              >
                <Ionicons name={shown ? 'eye-outline' : 'eye-off-outline'} size={21} color={shown ? colors.violet300 : colors.zinc500} />
              </Pressable>
            );
          }}
        />
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  content: { padding: spacing.lg },
  error: { fontSize: 13, color: colors.red300, marginBottom: spacing.md },
}));
