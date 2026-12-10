import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useClassProgress, useCycles } from '@clube-do-jogo/client';
import { projectedProgress, withProjectedProgress, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';
import { RetrospectiveBanner } from '@/areas/retrospective/banner';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton, SkeletonHold, useDelayedFlag } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { CycleActions, CycleHero } from './CycleHero';
import { NextMeetingCard } from './NextMeetingCard';
import { useClubCycle } from './use-club-cycle';

function HeroSkeleton({ shown }: { shown: boolean }) {
  return (
    <SkeletonHold shown={shown}>
      <Card>
        <Skeleton className="aspect-[5/2] w-full rounded-none" />
        <View className="gap-4 p-4">
          <View className="flex-row gap-4">
            <Skeleton className="-mt-14 aspect-[2/3] w-28 shrink-0" />
            <View className="min-w-0 flex-1 gap-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-7 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </View>
          </View>
          <Skeleton className="h-11 w-full" />
          <View className="min-h-11 flex-row gap-2">
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="size-11 rounded-full" />
          </View>
        </View>
      </Card>
    </SkeletonHold>
  );
}

export function NowTab({ slug, onOpenMembers, conversation }: { slug: string; onOpenMembers: () => void; conversation: ReactNode }) {
  const { userId, isAdmin, club } = useApp();
  const clubId = club?.id ?? null;
  const { activeCycle, loaded } = useClubCycle();
  const cycles = useCycles();
  const cyclesFailed = cycles.isError;
  const pending = !loaded && !cyclesFailed;
  const holding = useDelayedFlag(pending);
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
      ) : loaded ? (
        <Card className="min-h-52 justify-center px-5 py-6">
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
        </Card>
      ) : cyclesFailed ? (
        <EmptyState icon="alert-circle" title="Não foi possível carregar" action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void cycles.refetch()} />} />
      ) : (
        <HeroSkeleton shown={holding} />
      )}
      <RetrospectiveBanner />
      <NextMeetingCard clubId={clubId} base={base} />
      {conversation}
    </View>
  );
}
