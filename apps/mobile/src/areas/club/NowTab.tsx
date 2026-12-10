import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useClassProgress } from '@clube-do-jogo/client';
import { projectedProgress, withProjectedProgress, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { CycleActions, CycleHero } from './CycleHero';
import { NextMeetingCard } from './NextMeetingCard';
import { useClubCycle } from './use-club-cycle';

export function NowTab({ slug, onOpenMembers, conversation }: { slug: string; onOpenMembers: () => void; conversation: ReactNode }) {
  const { userId, isAdmin, club } = useApp();
  const clubId = club?.id ?? null;
  const { activeCycle } = useClubCycle();
  const game = activeCycle?.game ?? null;
  const progress = useClassProgress(game?.id, activeCycle?.month ?? '', false);
  const [diaryStatus, setDiaryStatus] = useState<{ gameId: string; status: GameStatus | null } | null>(null);
  const mine = diaryStatus && diaryStatus.gameId === game?.id ? projectedProgress(diaryStatus.status) : null;
  const rows = progress.data && withProjectedProgress(progress.data, userId, mine);
  const base = `/c/${slug}`;

  return (
    <View className="gap-4">
      {game && activeCycle ? (
        <CycleHero
          game={game}
          cycle={activeCycle}
          rows={rows}
          onOpenProgress={onOpenMembers}
          actions={<CycleActions game={game} onStatus={(status) => setDiaryStatus({ gameId: game.id, status })} />}
        />
      ) : (
        <View accessibilityLabel="Jogo do ciclo" className="min-h-52 justify-center rounded-card bg-surface-card px-5 py-6">
          <Text display className="text-title3">
            {isAdmin ? 'Escolha o primeiro jogo do clube' : 'O clube ainda não começou'}
          </Text>
          <Text className="mt-1 text-subhead text-label-2">
            {isAdmin
              ? 'Abra um jogo no catálogo e defina-o como jogo do clube. A conversa e a votação abrem junto.'
              : 'Quando um administrador escolher o primeiro jogo, ele aparece aqui.'}
          </Text>
          {isAdmin ? (
            <View className="mt-4 self-start">
              <Button variant="tinted" size="sm" title="Abrir catálogo" onPress={() => go('/jogos')} />
            </View>
          ) : null}
        </View>
      )}
      {conversation}
      <NextMeetingCard clubId={clubId} base={base} />
    </View>
  );
}
