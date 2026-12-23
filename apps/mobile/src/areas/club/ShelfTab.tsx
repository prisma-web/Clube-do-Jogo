import { View } from 'react-native';
import { useMonthClosing } from '@clube-do-jogo/client';
import { buildClubShelf, monthClosingLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameCollectionList } from '@/components/GameCollection';
import { go } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState, QueryState } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { BadgeShelf, ClubShelfSkeleton, ClubShelfTitle, useClubShelfGames } from '../library/Estante';
import { CyclesFailed } from './CyclesFailed';
import { MonthBackCover, MonthClosingSkeleton, MonthStoryTimeline } from './MonthClosing';
import { useClubCycle } from './use-club-cycle';

export function ShelfTab({ slug, month: requested }: { slug: string; month: string | null }) {
  const { userId, isDemo } = useApp();
  const { cycles, failed } = useClubCycle();
  const games = useClubShelfGames();
  const closed = buildClubShelf(cycles)
    .filter((box) => box.closed && box.game)
    .reverse();
  const month = closed.find((box) => box.month === requested)?.month ?? closed[0]?.month ?? null;
  const query = useMonthClosing(month ?? '', !!month);

  const header = month ? (
    <>
      <QueryState query={query} skeleton={<MonthClosingSkeleton />} errorTitle="Não foi possível abrir o fechamento">
        {(closing) =>
          closing ? (
            <View className="gap-4">
              <MonthBackCover closing={closing} slug={slug} />
              <Card className="px-4 pb-2">
                <MonthStoryTimeline closing={closing} />
              </Card>
            </View>
          ) : (
            <EmptyState title="Este mês não tem fechamento" action={<Button title="Ver o ciclo" onPress={() => go(`/c/${slug}/ciclos/${month}`)} />} />
          )
        }
      </QueryState>
      {games?.length ? <ClubShelfTitle /> : null}
    </>
  ) : null;

  const empty = failed ? (
    <CyclesFailed />
  ) : !month || games ? (
    <EmptyState icon="library" title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />
  ) : (
    <ClubShelfSkeleton />
  );

  return <GameCollectionList entries={games ?? []} signedIn={!!userId || isDemo} header={header} empty={empty} footer={userId ? <BadgeShelf userId={userId} own /> : null} />;
}
