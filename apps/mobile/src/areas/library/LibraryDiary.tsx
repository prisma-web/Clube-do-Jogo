import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import type { DiaryEntry } from '@clube-do-jogo/data';
import { useDiaryLogs, useProfileStats } from '@clube-do-jogo/client';
import { diaryErrorMessage, getRetrospectiveAvailability, groupEntriesByMonth, libraryLabels, profileDiaryNumbers } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { toRegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { go } from '@/lib/nav';
import { openRegistroPick } from '@/shell/registro-pick';
import { Counts } from '@/ui/badges';
import { Icon } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { toast } from '@/ui/overlayStore';
import { PageList } from '@/ui/screen';
import { DiaryRow, DiarySkeleton, MonthHeader } from './diary-parts';

type DiaryItem = { type: 'month'; key: string; label: string; total: number; first: boolean } | { type: 'entry'; key: string; entry: DiaryEntry; first: boolean; last: boolean };

function diaryItems(entries: readonly DiaryEntry[]): DiaryItem[] {
  return groupEntriesByMonth(entries).flatMap((month, index) => [
    { type: 'month' as const, key: `month:${month.key}`, label: month.label, total: month.entries.length, first: index === 0 },
    ...month.entries.map((entry, at) => ({ type: 'entry' as const, key: entry.id, entry, first: at === 0, last: at === month.entries.length - 1 })),
  ]);
}

const diaryKey = (item: DiaryItem) => item.key;
const diaryType = (item: DiaryItem) => item.type;

function YearSummary() {
  const { userId, clubs } = useApp();
  const stats = useProfileStats(userId);
  const retrospective = getRetrospectiveAvailability();
  return (
    <View className="gap-4">
      <View className="min-h-10">{stats.data?.visible ? <Counts items={profileDiaryNumbers(stats.data, new Date().getFullYear())} /> : null}</View>
      {retrospective.active && clubs.length > 0 ? (
        <ListSection>
          <ListRow leading={<Icon name="sparkles" size={20} color="accent-text" />} title={`Retrospectiva ${retrospective.year}`} subtitle={`Disponível até ${retrospective.endsLabel}`} onPress={() => go(`/retrospectiva/${retrospective.year}`)} />
        </ListSection>
      ) : null}
    </View>
  );
}

export function LibraryDiary() {
  const { userId } = useApp();
  const diary = useDiaryLogs(userId);
  const { edit } = useGameActions();
  const entries = diary.data;
  const items = useMemo(() => diaryItems(entries ?? []), [entries]);
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const open = useCallback((entry: DiaryEntry) => void edit(toRegistroGame(entry.game), entry), [edit]);
  const render = useCallback(
    ({ item }: { item: DiaryItem }) =>
      item.type === 'month' ? (
        <View style={{ paddingTop: item.first ? 0 : 24 }}>
          <MonthHeader label={item.label} total={item.total} />
        </View>
      ) : (
        <CardRow look={{ color, radius, edge }} first={item.first} last={item.last}>
          <DiaryRow entry={item.entry} onOpen={open} />
        </CardRow>
      ),
    [color, radius, edge, open],
  );

  const loadMore = () => {
    if (!diary.hasNextPage || diary.isFetchingNextPage) return;
    void diary.fetchNextPage().then((result) => {
      if (result.isError) toast({ message: diaryErrorMessage(result.error, 'Não foi possível carregar mais registros.'), tone: 'error' });
    });
  };

  const empty =
    diary.error && !entries ? (
      <EmptyState icon="alert-circle" title="Não foi possível carregar" message={diary.error.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void diary.refetch()} />} />
    ) : entries ? (
      <EmptyState icon="notebook-pen" title="Seu diário está vazio" action={<Button icon="plus" title={libraryLabels.add.diario} onPress={openRegistroPick} />} />
    ) : (
      <DiarySkeleton />
    );

  return (
    <PageList
      data={items}
      renderItem={render}
      keyExtractor={diaryKey}
      getItemType={diaryType}
      header={<YearSummary />}
      ListEmptyComponent={empty}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (!diary.isFetchNextPageError) loadMore();
      }}
      footer={
        items.length && diary.hasNextPage ? (
          <View className="items-center">
            <Button variant="gray" title="Mostrar mais antigos" loading={diary.isFetchingNextPage} onPress={loadMore} />
          </View>
        ) : null
      }
    />
  );
}
