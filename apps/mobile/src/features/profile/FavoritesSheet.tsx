import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isFavoriteHidden } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { useArrangeFavorites, type FavoriteEntry } from '@/state/diary-queries';
import { spacing, themedStyles, useThemeColors } from '@/theme';
import { SortableGames, useGameRowStyles } from './SortableGames';

export function FavoritesSheet({ entries, onClose }: { entries: readonly FavoriteEntry[]; onClose: () => void }) {
  const styles = useStyles();
  const rowStyles = useGameRowStyles();
  const colors = useThemeColors();
  const arrange = useArrangeFavorites();
  const [games, setGames] = useState(() => entries.map(entry => entry.game));
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set(entries.filter(isFavoriteHidden).map(entry => entry.game.id)));
  const [dragging, setDragging] = useState(false);
  const ids = games.map(game => game.id);
  const signature = ids.map(id => `${id}:${hidden.has(id)}`).join('|');
  const [initial] = useState(signature);
  const dirty = signature !== initial;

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
        {arrange.error ? <Text style={styles.error}>{arrange.error.message}</Text> : null}
        <SortableGames
          games={games}
          dimmed={hidden}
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
