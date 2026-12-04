import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { formatAverageRating, profileHighlights } from '@clube-do-jogo/domain';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { useProfileStats } from '@/state/diary-queries';
import { decorPanel, decorSquare, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { useFinishedGames } from './use-public-logs';

const COVERS_SHOWN = 4;

export function ProfileFinished({ userId }: { userId: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const stats = useProfileStats(userId);
  const [scale] = useRatingScale();
  const games = useFinishedGames(userId);
  if (!stats.data?.visible) return null;
  const { finished } = profileHighlights(stats.data);
  const average = stats.data.average_rating === null ? null : formatAverageRating(stats.data.average_rating, scale);
  if (!finished) return null;
  return (
    <View
      accessible
      accessibilityLabel={`${finished.value} ${finished.label}${average ? `, média ${average} de ${scale}` : ''}`}
      style={styles.card}
    >
      <Text style={styles.value}>{finished.value}</Text>
      <View style={styles.text}>
        <Text style={styles.label} numberOfLines={1}>{finished.label}</Text>
        {average ? (
          <View style={styles.average}>
            <Ionicons name="star" size={13} color={colors.violet400} />
            <Text style={styles.averageLabel}>{average} de média</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.covers}>
        {games.filter(game => game.image_url).slice(0, COVERS_SHOWN).map(game => {
          const url = gameCoverUrl(game.image_url);
          return <Image key={game.id} source={{ uri: url }} style={styles.cover} contentFit="cover" {...imageArrival(url)} />;
        })}
      </View>
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.xl, backgroundColor: colors.card, ...decorPanel(decor) },
  value: { fontSize: 32, fontWeight: '900', color: colors.foreground, fontVariant: ['tabular-nums'] },
  text: { flex: 1, gap: 2 },
  label: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  average: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  averageLabel: { fontSize: 13, color: colors.zinc400, fontVariant: ['tabular-nums'] },
  covers: { flexDirection: 'row', paddingLeft: 10 },
  cover: { width: 38, height: 52, marginLeft: -10, borderRadius: radii.sm, borderWidth: 2, borderColor: decor?.panel ?? colors.card, backgroundColor: colors.zinc900, ...decorSquare(decor) },
}));
