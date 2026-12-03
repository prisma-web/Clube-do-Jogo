import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { countGames } from '@clube-do-jogo/domain';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { PROFILE_SHELVES, parseProfileShelf } from '@/features/profile/profile-shelves';
import { useProfile } from '@/state/profile-queries';
import { spacing, themedStyles } from '@/theme';

export default function ProfileShelfScreen() {
  const styles = useStyles();
  const { id, estante } = useLocalSearchParams<{ id: string; estante?: string }>();
  const shelf = parseProfileShelf(estante);
  const profile = useProfile(String(id));
  const handlers = useGameHandlers();
  const games = shelf === 'finalizados' ? profile.data?.completed : profile.data?.backlog;
  const items = useMemo(() => (games ?? []).map(game => ({ game })), [games]);
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.noPad}>
      <Stack.Screen options={{ title: PROFILE_SHELVES[shelf] }} />
      {profile.isLoading ? (
        <LoadingState label="Carregando jogos…" />
      ) : profile.isError ? (
        <ErrorState message={profile.error.message} onRetry={() => void profile.refetch()} />
      ) : (
        <GameCollection
          {...handlers}
          items={items}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.count}>{countGames(items.length)}</Text>
              <GameViewToggle />
            </View>
          }
          ListEmptyComponent={<EmptyState icon="library-outline" title="Nenhum jogo por aqui" />}
        />
      )}
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  count: { fontSize: 13, color: colors.zinc400 },
}));
