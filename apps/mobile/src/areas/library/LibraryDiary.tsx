import { useMemo } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useDiaryLogs, useProfileStats } from '@clube-do-jogo/client';
import type { DiaryEntry } from '@clube-do-jogo/data';
import { diaryErrorMessage, getRetrospectiveAvailability, groupEntriesByMonth, profileDiaryNumbers } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { toRegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { go } from '@/lib/nav';
import { useColor, useRadius } from '@/theme';
import { openRegistroPick } from '@/shell/registro-pick';
import { Counts } from '@/ui/badges';
import { Icon } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { toast } from '@/ui/overlayStore';
import { ScreenList } from '@/ui/screen';
import { DiaryRow, DiarySkeleton, MonthHeader } from './diary-parts';

type Item = { kind: 'summary' } | { kind: 'state' } | { kind: 'month'; key: string; label: string; total: number; first: boolean } | { kind: 'row'; entry: DiaryEntry; first: boolean; last: boolean } | { kind: 'more' };

function YearSummary() {
  const { userId, clubs } = useApp();
  const stats = useProfileStats(userId);
  const retrospective = getRetrospectiveAvailability();
  return (
    <View className="gap-4 pb-6">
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
  const accent = useColor('accent');
  const radius = useRadius('card');
  const entries = diary.data;
  const items = useMemo<Item[]>(() => {
    const list: Item[] = [{ kind: 'summary' }];
    if (!entries?.length) return [...list, { kind: 'state' }];
    for (const month of groupEntriesByMonth(entries)) {
      list.push({ kind: 'month', key: month.key, label: month.label, total: month.entries.length, first: list.length === 1 });
      month.entries.forEach((entry, index) => list.push({ kind: 'row', entry, first: index === 0, last: index === month.entries.length - 1 }));
    }
    if (diary.hasNextPage) list.push({ kind: 'more' });
    return list;
  }, [entries, diary.hasNextPage]);

  const loadMore = () => {
    if (!diary.hasNextPage || diary.isFetchingNextPage) return;
    void diary.fetchNextPage().then((result) => {
      if (result.isError) toast({ message: diaryErrorMessage(result.error, 'Não foi possível carregar mais registros.'), tone: 'error' });
    });
  };

  return (
    <ScreenList
      header={{ title: 'Diário', back: '/biblioteca', trailing: <IconButton icon="plus" label="Registrar um jogo" variant="tinted" onPress={openRegistroPick} /> }}
      data={items}
      getItemType={(item) => item.kind}
      keyExtractor={(item) => (item.kind === 'row' ? item.entry.id : item.kind === 'month' ? `m:${item.key}` : item.kind)}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      onRefresh={() => void diary.refetch()}
      refreshing={diary.isRefetching && !diary.isFetchingNextPage}
      renderItem={({ item }) => {
        if (item.kind === 'summary') return <YearSummary />;
        if (item.kind === 'state')
          return diary.error && !entries ? (
            <EmptyState icon="alert-circle" title="Não foi possível carregar" message={diary.error.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void diary.refetch()} />} />
          ) : entries ? (
            <EmptyState icon="notebook-pen" title="Seu diário está vazio" action={<Button icon="plus" title="Registrar um jogo" onPress={openRegistroPick} />} />
          ) : (
            <DiarySkeleton />
          );
        if (item.kind === 'month')
          return (
            <View className={item.first ? '' : 'pt-6'}>
              <MonthHeader label={item.label} total={item.total} />
            </View>
          );
        if (item.kind === 'more')
          return (
            <View className="items-center py-6">
              {diary.isFetchingNextPage ? <ActivityIndicator color={accent} /> : <Button variant="gray" title="Mostrar mais antigos" onPress={loadMore} />}
            </View>
          );
        return (
          <View className="overflow-hidden bg-surface-card" style={{ borderTopLeftRadius: item.first ? radius : 0, borderTopRightRadius: item.first ? radius : 0, borderBottomLeftRadius: item.last ? radius : 0, borderBottomRightRadius: item.last ? radius : 0 }}>
            {item.first ? null : <View className="ml-4 h-hairline bg-separator" />}
            <DiaryRow entry={item.entry} onOpen={() => void edit(toRegistroGame(item.entry.game), item.entry)} />
          </View>
        );
      }}
    />
  );
}
