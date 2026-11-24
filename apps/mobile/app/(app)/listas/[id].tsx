import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { DIARY_VISIBILITY_LABELS, countGames } from '@clube-do-jogo/domain';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useGameActions } from '@/features/diary/GameActions';
import { gameCoverUrl } from '@/lib/media';
import { useApp } from '@/state/app-provider';
import { useListDetail, useToggleListItem } from '@/state/diary-queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

/** One list: its games in order (numbered when ranked), each with its note; the owner can take games out. */
export default function ListScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const actions = useGameActions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useApp();
  const detail = useListDetail(String(id));
  const remove = useToggleListItem();

  if (detail.isLoading) return <Screen edges={[]}><LoadingState label="Carregando lista…" /></Screen>;
  if (detail.isError) return <Screen edges={[]}><ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} /></Screen>;
  if (!detail.data) return <Screen edges={[]}><EmptyState icon="list-outline" title="Lista indisponível" /></Screen>;
  const { list, owner, items } = detail.data;
  const mine = list.owner_id === userId;

  return (
    <Screen edges={[]} onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Stack.Screen options={{ title: list.title }} />
      <Text style={styles.title} accessibilityRole="header">{list.title}</Text>
      <Text style={styles.meta}>
        {[owner && !mine ? owner.name : null, countGames(items.length), DIARY_VISIBILITY_LABELS[list.visibility]].filter(Boolean).join(' · ')}
      </Text>
      {list.description ? <Text style={styles.description}>{list.description}</Text> : null}
      {items.length ? (
        <View style={styles.card}>
          {items.map((item, index) => (
            <Pressable
              key={item.game.id}
              onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
              onLongPress={() => actions.openMenu(item.game)}
              delayLongPress={350}
              accessibilityRole="button"
              style={[styles.row, index > 0 && styles.separated]}
            >
              {list.ranked ? <Text style={styles.rank}>{index + 1}</Text> : null}
              <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.cover} contentFit="cover" />
              <View style={styles.text}>
                <Text style={styles.gameTitle} numberOfLines={2}>{item.game.title}</Text>
                {item.note ? <Text style={styles.note} numberOfLines={3}>{item.note}</Text> : null}
              </View>
              {mine ? (
                <Pressable
                  onPress={() => remove.mutate({ listId: list.id, gameId: item.game.id, add: false })}
                  disabled={remove.isPending}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Tirar ${item.game.title} da lista`}
                >
                  <Ionicons name="remove-circle-outline" size={20} color={colors.zinc500} />
                </Pressable>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <EmptyState icon="list-outline" title="Lista vazia" description="Adicione jogos pelo botão de lista na ficha de cada um." />
      )}
      {remove.error ? <Text style={styles.error}>{remove.error.message}</Text> : null}
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  title: { ...typography.h2, fontSize: 24, color: colors.foreground },
  meta: { fontSize: 13, color: colors.zinc500, marginTop: 4 },
  description: { fontSize: 15, lineHeight: 21, color: colors.zinc300, marginTop: spacing.md },
  card: { marginTop: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  rank: { width: 22, textAlign: 'center', fontSize: 16, fontWeight: '900', color: colors.violet300, fontVariant: ['tabular-nums'] },
  cover: { width: 44, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  gameTitle: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  note: { fontSize: 13, color: colors.zinc400 },
  error: { color: colors.red300, fontSize: 13, marginTop: spacing.sm },
}));
