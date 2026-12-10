import { View } from 'react-native';
import { useMonthClosing } from '@clube-do-jogo/client';
import { buildClubShelf, monthClosingLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState, QueryState } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { BadgeShelf, ClubShelfGames } from '../library/Estante';
import { MonthBackCover, MonthClosingSkeleton, MonthStoryTimeline } from './MonthClosing';
import { useClubCycle } from './use-club-cycle';

export function ShelfTab({ slug, month: requested }: { slug: string; month: string | null }) {
  const { userId } = useApp();
  const { cycles } = useClubCycle();
  const closed = buildClubShelf(cycles)
    .filter((box) => box.closed && box.game)
    .reverse();
  const month = closed.find((box) => box.month === requested)?.month ?? closed[0]?.month ?? null;
  const query = useMonthClosing(month ?? '', !!month);

  return (
    <View className="gap-6">
      {month ? (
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
          <ClubShelfGames />
        </>
      ) : (
        <EmptyState icon="library" title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />
      )}
      {userId ? <BadgeShelf userId={userId} own /> : null}
    </View>
  );
}
