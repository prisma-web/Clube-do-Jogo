import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import type { GameItem, GameItemHandlers } from './GameCard';
import { HOLD_MS } from '@/lib/motion';
import { GameMeta } from './GameMeta';

export const GameListRow = memo(function GameListRow({ game, status, rating, liked, rank, note, leading, meta, trailing, onPress, onMenu, accessibilityLabel, testID }: Omit<GameItem, 'key'> & GameItemHandlers & {
  leading?: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const state = status ? gameStatusMeta(colors)[status] : null;
  const cover = gameCoverUrl(game.image_url);
  const details = (
    <>
      {leading}
      {rank ? <Text style={styles.rank}>{rank}</Text> : null}
      <Image source={{ uri: cover }} recyclingKey={game.id} style={styles.cover} contentFit="cover" {...imageArrival(cover)} />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>{game.title}</Text>
        {meta ?? <GameMeta year={game.release_year} rating={rating} liked={liked} note={note} />}
      </View>
      {state ? <Ionicons name={state.icon} size={17} color={state.color} accessibilityLabel={state.label} /> : null}
      {trailing}
    </>
  );
  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable
          onPress={() => onPress(game)}
          delayLongPress={HOLD_MS}
          onLongPress={onMenu ? () => onMenu(game) : undefined}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? [rank ? `${rank}º` : null, game.title, state?.label].filter(Boolean).join(', ')}
          style={pressedStyle(styles.details)}
        >
          {details}
        </Pressable>
      ) : <View style={styles.details}>{details}</View>}
      {onMenu ? (
        <Pressable onPress={() => onMenu(game)} accessibilityRole="button" accessibilityLabel={`Ações de ${game.title}`} style={pressedStyle(styles.menu)}>
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.zinc400} />
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', height: 66, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  details: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, height: '100%' },
  rank: { minWidth: 22, textAlign: 'center', fontSize: 15, fontWeight: '800', color: colors.zinc300, fontVariant: ['tabular-nums'] },
  cover: { width: 40, height: 54, borderRadius: radii.sm - 2, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.foreground },
  menu: { width: 44, height: 44, marginRight: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
}));
