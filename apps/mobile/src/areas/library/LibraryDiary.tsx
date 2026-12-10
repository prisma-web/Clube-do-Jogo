import { View } from 'react-native';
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
import { toast } from '@/ui/overlayStore';
import { DiaryRows, DiarySkeleton, MonthHeader } from './diary-parts';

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

  const loadMore = () => {
    if (!diary.hasNextPage || diary.isFetchingNextPage) return;
    void diary.fetchNextPage().then((result) => {
      if (result.isError) toast({ message: diaryErrorMessage(result.error, 'Não foi possível carregar mais registros.'), tone: 'error' });
    });
  };

  return (
    <>
      <YearSummary />
      {!entries?.length ? (
        diary.error && !entries ? (
          <EmptyState icon="alert-circle" title="Não foi possível carregar" message={diary.error.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void diary.refetch()} />} />
        ) : entries ? (
          <EmptyState icon="notebook-pen" title="Seu diário está vazio" action={<Button icon="plus" title={libraryLabels.add.diario} onPress={openRegistroPick} />} />
        ) : (
          <DiarySkeleton />
        )
      ) : (
        <View className="gap-6">
          {groupEntriesByMonth(entries).map((month) => (
            <View key={month.key}>
              <MonthHeader label={month.label} total={month.entries.length} />
              <DiaryRows entries={month.entries} onOpen={(entry) => void edit(toRegistroGame(entry.game), entry)} />
            </View>
          ))}
          {diary.hasNextPage ? (
            <View className="items-center">
              <Button variant="gray" title="Mostrar mais antigos" loading={diary.isFetchingNextPage} onPress={loadMore} />
            </View>
          ) : null}
        </View>
      )}
    </>
  );
}
