import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { Timeline } from '@/features/timeline/Timeline';
import { useApp } from '@/state/app-provider';
import { useClubCycles } from '@/state/club-queries';

/** The open cycle's conversation, on its own page (from the club page's "Conversa"). */
export default function ConversationScreen() {
  const { activeMonth } = useApp();
  const cycles = useClubCycles();
  const cycle = cycles.data?.cycles.find(item => item.status === 'active') ?? null;
  return (
    <Screen edges={[]} onRefresh={() => void cycles.refetch()} refreshing={cycles.isRefetching}>
      {cycles.isLoading ? (
        <LoadingState label="Carregando conversa…" />
      ) : cycles.isError ? (
        <ErrorState message={cycles.error.message} onRetry={() => void cycles.refetch()} />
      ) : cycle ? (
        <Timeline gameId={cycle.game_id} clubMonth={cycle.month || activeMonth} />
      ) : (
        <EmptyState icon="chatbubbles-outline" title="Sem conversa aberta" description="A conversa abre junto com o jogo do ciclo." />
      )}
    </Screen>
  );
}
