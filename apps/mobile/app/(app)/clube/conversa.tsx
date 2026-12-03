import { StyleSheet } from 'react-native';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { Timeline } from '@/features/timeline/Timeline';
import { useApp } from '@/state/app-provider';
import { useClubCycles } from '@/state/club-queries';

const styles = StyleSheet.create({ noPad: { flex: 1, paddingHorizontal: 0, paddingTop: 0 } });

export default function ConversationScreen() {
  const { activeMonth } = useApp();
  const cycles = useClubCycles();
  const cycle = cycles.data?.cycles.find(item => item.status === 'active') ?? null;
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.noPad}>
      {cycles.isLoading ? (
        <LoadingState label="Carregando conversa…" />
      ) : cycles.isError ? (
        <ErrorState message={cycles.error.message} onRetry={() => void cycles.refetch()} />
      ) : cycle ? (
        <Timeline gameId={cycle.game_id} clubMonth={cycle.month || activeMonth} fill />
      ) : (
        <EmptyState icon="chatbubbles-outline" title="Sem conversa aberta" description="A conversa abre junto com o jogo do ciclo." />
      )}
    </Screen>
  );
}
