import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useClassProgress } from '@clube-do-jogo/client';
import { formatCycle } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Button, IconButton } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { TopBar } from '@/ui/screen';
import { Conversation } from './conversation/Conversation';
import { useClubCycle } from './use-club-cycle';

export function cycleThreadId(cycle: { id?: string; month: string } | null, isDemo: boolean): string | null {
  if (!cycle) return null;
  return cycle.id || (isDemo ? `demo-${cycle.month}` : null);
}

export function ConversationPage() {
  const { userId, isDemo, club } = useApp();
  const { escrever } = useLocalSearchParams<{ escrever?: string }>();
  const { activeCycle, cycles } = useClubCycle();
  const threadId = cycleThreadId(activeCycle, isDemo);
  const progress = useClassProgress(activeCycle?.game_id, activeCycle?.month ?? '', false);
  const finished = activeCycle && progress.data?.some((row) => row.user_id === userId && row.status === 'finished') ? [activeCycle.game_id] : [];
  if (!activeCycle || !threadId) {
    return (
      <View className="flex-1 bg-bg">
        <TopBar title="Conversa" back="/clube" />
        <EmptyState
          icon="message-circle"
          title="Ainda não há conversa"
          message="A conversa começa junto com o primeiro ciclo do clube."
          action={<Button title="Voltar ao clube" onPress={() => go(club ? `/c/${club.slug}` : '/clube')} />}
        />
      </View>
    );
  }
  const game = activeCycle.game?.title;
  return (
    <Conversation
      key={threadId}
      kind="cycle"
      threadId={threadId}
      autoFocus={escrever === '1'}
      viewerFinishedGameIds={finished}
      emptyMessage={game ? `Comece a conversa sobre ${game}.` : undefined}
      header={(menu) => (
        <TopBar
          title="Conversa"
          subtitle={[game, formatCycle(cycles, activeCycle.month)].filter(Boolean).join(' · ')}
          back="/clube"
          trailing={menu ? <IconButton icon="ellipsis" label="Opções da conversa" variant="plain" menu={menu} menuOnTap /> : <View className="size-11" />}
        />
      )}
    />
  );
}
