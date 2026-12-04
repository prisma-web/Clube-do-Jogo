import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { GAME_STATUS_LABELS, canWant } from '@clube-do-jogo/domain';
import { useApp } from '@/state/app-provider';
import { useGameNotesCount, useIsFavorite, useSetFavorite, type DiaryGame } from '@/state/diary-queries';
import { useGameRegistros } from '@/state/registro-queries';
import { decorOutline, pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { useGameActions } from './game-actions-context';
import type { IconName } from './status-meta';

export function GameTiles({ game, onLeave }: { game: DiaryGame; onLeave?: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { isDemo } = useApp();
  const { want, openList } = useGameActions();
  const registros = useGameRegistros(game.id).data;
  const favorite = useIsFavorite(game.id).data;
  const { mutate: setFavorite } = useSetFavorite();
  const notes = useGameNotesCount(game.id).data;
  const wanted = registros?.status === 'want';
  return (
    <View style={styles.row}>
      {registros && canWant(registros.status) ? (
        <Tile
          icon={wanted ? 'bookmark' : 'bookmark-outline'}
          color={wanted ? colors.violet300 : undefined}
          label={GAME_STATUS_LABELS.want}
          checked={wanted}
          onPress={() => want(game, !wanted)}
        />
      ) : null}
      <Tile
        icon={favorite ? 'heart' : 'heart-outline'}
        color={favorite ? colors.pink400 : undefined}
        label="Favorito"
        checked={Boolean(favorite)}
        disabled={favorite === undefined && !isDemo}
        onPress={() => setFavorite({ gameId: game.id, favorite: !favorite })}
      />
      <Tile icon="list" label="Lista" onPress={() => openList(game)} />
      <Tile
        icon="create-outline"
        label="Anotar"
        count={notes}
        onPress={() => {
          onLeave?.();
          router.push({ pathname: '/(app)/anotacoes/[id]', params: { id: game.id, title: game.title } });
        }}
      />
    </View>
  );
}

function Tile({ icon, color, label, count, checked, disabled, onPress }: {
  icon: IconName;
  color?: string;
  label: string;
  count?: number;
  checked?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={checked === undefined ? 'button' : 'switch'}
      accessibilityLabel={count ? `${label}, ${count === 1 ? '1 anotação' : `${count} anotações`}` : label}
      accessibilityState={{ checked, disabled }}
      style={pressedStyle(styles.tile)}
    >
      <Ionicons name={icon} size={22} color={color ?? colors.zinc300} />
      <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
      {count ? <Text style={styles.count}>{count}</Text> : null}
    </Pressable>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  row: { flexDirection: 'row', gap: 6 },
  tile: {
    flex: 1,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    ...decorOutline(decor),
  },
  label: { maxWidth: '100%', paddingHorizontal: 2, fontSize: 12, fontWeight: '600', color: colors.zinc300 },
  count: { position: 'absolute', top: 5, right: 8, fontSize: 11, fontWeight: '700', color: colors.zinc400, fontVariant: ['tabular-nums'] },
}));
