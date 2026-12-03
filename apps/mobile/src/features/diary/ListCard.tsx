import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { countGames } from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import type { ListSummary } from '@/state/diary-queries';
import { radii, spacing, themedStyles } from '@/theme';

export function ListCard({ list }: { list: ListSummary }) {
  const styles = useStyles();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/(app)/listas/[id]', params: { id: list.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.covers}>
        {list.covers.slice(0, 5).map((game, index) => (
          <Image key={game.id} source={{ uri: gameCoverUrl(game.image_url) }} style={[styles.cover, { marginLeft: index ? -18 : 0, zIndex: 5 - index }]} contentFit="cover" />
        ))}
      </View>
      <Text style={styles.title} numberOfLines={1}>{list.title}</Text>
      <Text style={styles.count}>{countGames(list.item_count)}</Text>
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  card: { padding: spacing.md, borderRadius: radii.xl, backgroundColor: colors.surfaceSofter, borderWidth: 1, borderColor: colors.hairline, gap: 4 },
  pressed: { opacity: 0.8 },
  covers: { flexDirection: 'row', marginBottom: spacing.sm },
  cover: { width: 52, aspectRatio: 3 / 4, borderRadius: radii.sm, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.zinc900 },
  title: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  count: { fontSize: 13, color: colors.zinc500 },
}));
