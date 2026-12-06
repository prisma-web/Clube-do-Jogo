import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { countGames } from '@clube-do-jogo/domain';
import { GameCoverImage } from '@/components/GameCoverImage';
import type { ListSummary } from '@/state/diary-queries';
import { radii, spacing, themedStyles } from '@/theme';

export function ListCard({ list }: { list: ListSummary }) {
  const styles = useStyles();
  const router = useRouter();
  const openList = () => router.push({ pathname: '/(app)/listas/[id]', params: { id: list.id } });
  return (
    <View style={styles.card}>
      <View style={styles.covers}>
        {list.covers.slice(0, 5).map((game, index) => (
          <GameCoverImage key={game.id} game={game} style={[styles.cover, { marginLeft: index ? -18 : 0, zIndex: 5 - index }]} />
        ))}
      </View>
      <Pressable onPress={openList} accessibilityRole="button" style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
        <Text style={styles.title} numberOfLines={1}>{list.title}</Text>
        <Text style={styles.count}>{countGames(list.item_count)}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  card: { padding: spacing.md, borderRadius: radii.xl, backgroundColor: colors.surfaceSofter, borderWidth: 1, borderColor: colors.hairline, gap: 4 },
  link: { gap: 4 },
  pressed: { opacity: 0.8 },
  covers: { flexDirection: 'row', marginBottom: spacing.sm },
  cover: { width: 52, aspectRatio: 3 / 4, borderRadius: radii.sm, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.zinc900 },
  title: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  count: { fontSize: 13, color: colors.zinc500 },
}));
