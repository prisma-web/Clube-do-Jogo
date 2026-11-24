import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { type GameStatus } from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';
import type { DiaryGame } from '@/state/diary-queries';
import { useGameActions } from './GameActions';
import { Stars } from './Stars';
import { gameStatusMeta } from './status-meta';

/**
 * A game's cover as a tappable poster: tap opens the game, long press opens its personal menu (Registrar,
 * Status, Favorito, Lista). The status shows in the corner when given; stars and ♥ under it when given.
 */
export function GamePoster({ game, status, rating, liked, caption, style }: {
  game: DiaryGame;
  status?: GameStatus | null;
  rating?: number | null;
  liked?: boolean;
  caption?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const actions = useGameActions();
  const meta = status ? gameStatusMeta(colors)[status] : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } })}
      onLongPress={() => actions.openMenu(game)}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={[game.title, meta?.label].filter(Boolean).join(', ')}
      accessibilityHint="Toque e segure para registrar, mudar o status ou adicionar a uma lista"
      accessibilityActions={[{ name: 'longpress', label: 'Ações do jogo' }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'longpress') actions.openMenu(game); }}
      style={({ pressed }) => [styles.poster, style, pressed && styles.pressed]}
    >
      <View style={styles.coverWrap}>
        <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cover} contentFit="cover" transition={120} />
        {meta ? (
          <View style={styles.badge}>
            <Ionicons name={meta.icon} size={13} color={meta.color} />
          </View>
        ) : null}
      </View>
      {caption ? <Text style={styles.caption} numberOfLines={2}>{game.title}</Text> : null}
      {rating || liked ? (
        <View style={styles.marks}>
          <Stars rating={rating} size={10} />
          {liked ? <Ionicons name="heart" size={10} color={colors.pink400} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  poster: { gap: 4 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  coverWrap: { borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.zinc900, borderWidth: 1, borderColor: colors.hairline },
  cover: { width: '100%', aspectRatio: 3 / 4 },
  badge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  caption: { fontSize: 12, fontWeight: '600', color: colors.zinc300, paddingHorizontal: 2 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: 2 },
}));
