import { FlatList, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ListCard } from '@/features/diary/ListCard';
import { ProfileTheme } from '@/features/profile/ProfileTheme';
import { PROFILE_SECTIONS, parseProfileSection, publicLists } from '@/features/profile/profile-sections';
import { ReviewCard } from '@/features/profile/ReviewCard';
import { useRecentGames, useReviews } from '@/features/profile/use-public-logs';
import { useLists } from '@/state/diary-queries';
import { spacing, themedStyles, themeFontStyle, useNativeTheme } from '@/theme';

export default function ProfileSectionScreen() {
  const { id, ver } = useLocalSearchParams<{ id: string; ver?: string }>();
  return (
    <ProfileTheme profileId={String(id)}>
      <ProfileSection userId={String(id)} ver={ver} />
    </ProfileTheme>
  );
}

function ProfileSection({ userId, ver }: { userId: string; ver?: string }) {
  const styles = useStyles();
  const { colors, shape } = useNativeTheme();
  const section = parseProfileSection(ver);
  const Content = { jogos: Games, resenhas: Reviews, listas: Lists }[section];
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.noPad}>
      <Stack.Screen
        options={{
          title: PROFILE_SECTIONS[section],
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerTitleStyle: { fontWeight: '800', fontSize: 17, ...themeFontStyle(shape) },
        }}
      />
      <Content userId={userId} />
    </Screen>
  );
}

function Games({ userId }: { userId: string }) {
  const styles = useStyles();
  const handlers = useGameHandlers();
  const { query, games } = useRecentGames(userId);
  if (query.isLoading) return <LoadingState label="Carregando jogos…" />;
  if (query.isError && !query.data) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  return (
    <GameCollection
      {...handlers}
      items={games}
      onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
      ListHeaderComponent={<View style={styles.tools}><GameViewToggle /></View>}
      ListEmptyComponent={<EmptyState icon="game-controller-outline" title="Nenhum jogo por aqui" />}
    />
  );
}

function Reviews({ userId }: { userId: string }) {
  const styles = useStyles();
  const { query, reviews } = useReviews(userId);
  if (query.isLoading) return <LoadingState label="Carregando resenhas…" />;
  if (query.isError && !query.data) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      data={reviews}
      keyExtractor={entry => entry.id}
      renderItem={({ item }) => <ReviewCard entry={item} />}
      onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
      contentContainerStyle={styles.content}
      ListEmptyComponent={<EmptyState icon="chatbox-outline" title="Nenhuma resenha por aqui" />}
    />
  );
}

function Lists({ userId }: { userId: string }) {
  const styles = useStyles();
  const query = useLists(userId);
  if (query.isLoading) return <LoadingState label="Carregando listas…" />;
  if (query.isError && !query.data) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      data={publicLists(query.data)}
      keyExtractor={list => list.id}
      renderItem={({ item }) => <ListCard list={item} />}
      contentContainerStyle={[styles.content, styles.lists]}
      ListEmptyComponent={<EmptyState icon="list-outline" title="Nenhuma lista por aqui" />}
    />
  );
}

const useStyles = themedStyles(() => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  tools: { alignItems: 'flex-end' },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2 },
  lists: { gap: spacing.sm, paddingTop: spacing.sm },
}));
