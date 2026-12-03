import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { RatingValue } from '@/components/RatingValue';
import { decorAccentPanel, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { type Game } from '@clube-do-jogo/domain';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';

export function GameListRow({ game, onPress, onLongPress, action, subtitle }: {
  game: Pick<Game, 'id' | 'title' | 'image_url'> & Partial<Pick<Game, 'duration_hours' | 'average_rating' | 'release_year'>>;
  onPress?: () => void;
  onLongPress?: () => void;
  action?: ReactNode;
  subtitle?: ReactNode;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const cover = gameCoverUrl(game.image_url);
  const details = (
    <>
      <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" accessibilityLabel={`Capa de ${game.title}`} {...imageArrival(cover)} />
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>{game.title}</Text>
        {game.duration_hours || game.average_rating != null || game.release_year ? (
          <View style={styles.metaRow}>
            {game.duration_hours ? (
              <View style={styles.metaItem}>
                <Ionicons name="time-outline" size={12} color={colors.zinc500} />
                <Text style={styles.metaText}>{game.duration_hours} h</Text>
              </View>
            ) : null}
            {game.average_rating != null ? <RatingValue value={game.average_rating / 10} size={12} /> : null}
            {game.release_year ? (
              <View style={styles.metaItem}>
                <Ionicons name="calendar-outline" size={12} color={colors.zinc500} />
                <Text style={styles.metaText}>{game.release_year}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {subtitle}
      </View>
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          {details}
          {action ? <View style={styles.action}>{action}</View> : null}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Pressable
          onPress={onPress}
          onLongPress={onLongPress}
          delayLongPress={350}
          accessibilityRole="button"
          accessibilityLabel={`Ver detalhes de ${game.title}`}
          style={({ pressed }) => [styles.detailsPressable, pressed && styles.pressed]}
        >
          {details}
        </Pressable>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.md,
    ...decorAccentPanel(decor),
  },
  pressed: { opacity: 0.85 },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  detailsPressable: { flex: 1, flexDirection: 'row', gap: spacing.md, alignItems: 'center', minWidth: 0 },
  cover: { width: 56, height: 76, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  info: { flex: 1, gap: 6, minWidth: 0 },
  title: { ...typography.h3, fontSize: 14, color: colors.foreground },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { ...typography.tiny, color: colors.zinc500, textTransform: 'none' },
  action: { alignItems: 'flex-end', justifyContent: 'center', gap: spacing.xs },
}));
