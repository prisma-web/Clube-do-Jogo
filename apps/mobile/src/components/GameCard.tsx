import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { GameStatus } from '@clube-do-jogo/domain';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import type { DiaryGame } from '@/state/diary-queries';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { HOLD_MS } from '@/lib/motion';
import { GameMeta } from './GameMeta';

export interface GameItem {
  game: DiaryGame;
  key?: string;
  status?: GameStatus | null;
  rating?: number | null;
  liked?: boolean;
  rank?: number | null;
  note?: string | null;
}

export interface GameItemHandlers {
  onPress?: (game: DiaryGame) => void;
  onMenu?: (game: DiaryGame) => void;
}

export const GameCard = memo(function GameCard({ game, status, rating, liked, rank, note, width, onPress, onMenu }: Omit<GameItem, 'key'> & GameItemHandlers & { width: number }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const meta = status ? gameStatusMeta(colors)[status] : null;
  const cover = gameCoverUrl(game.image_url);
  return (
    <View style={{ width }}>
      <Pressable
        onPress={() => onPress?.(game)}
        delayLongPress={HOLD_MS}
        onLongPress={onMenu ? () => onMenu(game) : undefined}
        accessibilityRole="button"
        accessibilityLabel={[rank ? `${rank}º` : null, game.title, meta?.label].filter(Boolean).join(', ')}
        style={pressedStyle(styles.press)}
      >
        <View style={styles.cover}>
          <Image source={{ uri: cover }} recyclingKey={game.id} style={styles.image} contentFit="cover" {...imageArrival(cover)} />
          {meta ? (
            <View style={[styles.badge, styles.status]}>
              <Ionicons name={meta.icon} size={14} color={meta.color} />
            </View>
          ) : null}
          {rank ? <View style={[styles.badge, styles.rank]}><Text style={styles.rankText}>{rank}</Text></View> : null}
        </View>
        <View style={[styles.caption, Boolean(onMenu) && styles.captionMenu]}>
          <Text style={styles.title} numberOfLines={2}>{game.title}</Text>
          <GameMeta year={game.release_year} rating={rating} liked={liked} note={note} noteLines={2} />
        </View>
      </Pressable>
      {onMenu ? (
        <Pressable
          onPress={() => onMenu(game)}
          accessibilityRole="button"
          accessibilityLabel={`Ações de ${game.title}`}
          style={pressedStyle(styles.menu, { top: width / COVER_RATIO })}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.zinc400} />
        </Pressable>
      ) : null}
    </View>
  );
});

const COVER_RATIO = 264 / 374;

const useStyles = themedStyles(colors => ({
  press: { gap: spacing.sm },
  cover: { aspectRatio: COVER_RATIO, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.zinc900 },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 6, minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.72)' },
  status: { right: 6 },
  rank: { left: 6 },
  rankText: { fontSize: 13, fontWeight: '800', color: colors.white, fontVariant: ['tabular-nums'] },
  caption: { gap: 2, paddingHorizontal: 2 },
  captionMenu: { paddingRight: 40 },
  title: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: colors.foreground },
  menu: { position: 'absolute', right: -6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
}));
