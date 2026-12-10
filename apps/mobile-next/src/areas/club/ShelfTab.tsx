import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useMonthClosing } from '@clube-do-jogo/client';
import { buildClubShelf, monthClosingLabels } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { SectionHeader } from '@/ui/list';
import { Poster } from '@/ui/media';
import { MonthBackCover, MonthClosingSkeleton, MonthStoryTimeline } from './MonthClosing';
import { useClubCycle } from './use-club-cycle';

const COLUMNS = 3;
const GAP = 12;

export function ShelfTab({ slug, month: requested, onMonth }: { slug: string; month: string | null; onMonth: (month: string) => void }) {
  const { cycles } = useClubCycle();
  const [width, setWidth] = useState(0);
  const closed = buildClubShelf(cycles)
    .filter((box) => box.closed && box.game)
    .reverse();
  const month = closed.find((box) => box.month === requested)?.month ?? closed[0]?.month ?? null;
  const query = useMonthClosing(month ?? '', !!month);
  const tile = width ? (width - GAP * (COLUMNS - 1)) / COLUMNS : 0;

  if (!month) return <EmptyState icon="library" title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />;
  return (
    <View className="gap-6">
      {query.isPending ? (
        <MonthClosingSkeleton />
      ) : query.isError ? (
        <EmptyState icon="cloud-off" title="Não foi possível abrir o fechamento" action={<Button variant="tinted" title="Tentar novamente" onPress={() => void query.refetch()} />} />
      ) : query.data ? (
        <View className="gap-4">
          <MonthBackCover closing={query.data} slug={slug} />
          <View className="rounded-card bg-surface-card px-4 pb-2">
            <MonthStoryTimeline closing={query.data} />
          </View>
        </View>
      ) : (
        <EmptyState title="Este mês não tem fechamento" action={<Button title="Ver o ciclo" onPress={() => go(`/c/${slug}/ciclos/${month}`)} />} />
      )}
      <View>
        <SectionHeader title="Jogos do clube" />
        <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} className="mt-2 flex-row flex-wrap" style={{ gap: GAP }}>
          {tile
            ? closed.map((box) => (
                <View key={box.month} style={{ width: tile }} className="gap-1.5">
                  <Poster src={box.game!.image_url} title={box.game!.title} width={tile} onPress={() => go(`/jogos/${box.game!.id}`)} />
                  <Press feedback="none" label={`${box.label}: ${box.game!.title}`} accessibilityState={{ selected: box.month === month }} onPress={() => onMonth(box.month)}>
                    <Text numberOfLines={2} className="text-footnote font-medium">
                      {box.game!.title}
                    </Text>
                    <Text numberOfLines={1} className={`text-caption ${box.month === month ? 'text-accent-text' : 'text-label-2'}`}>
                      {box.label}
                    </Text>
                  </Press>
                </View>
              ))
            : null}
        </View>
      </View>
    </View>
  );
}
