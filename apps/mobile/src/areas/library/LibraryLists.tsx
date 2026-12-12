import { useCallback } from 'react';
import { View } from 'react-native';
import { useLists } from '@clube-do-jogo/client';
import type { ListSummary } from '@clube-do-jogo/data';
import { listLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ListCard, ListCardSkeleton } from '@/components/ListCard';
import { Button } from '@/ui/button';
import { EmptyState, QueryState } from '@/ui/feedback';
import { PageList } from '@/ui/screen';

const listKey = (list: ListSummary) => list.id;

export function LibraryLists({ onCreate }: { onCreate: () => void }) {
  const { userId } = useApp();
  const lists = useLists(userId);
  const render = useCallback(
    ({ item }: { item: ListSummary }) => (
      <View className="pb-3">
        <ListCard list={item} />
      </View>
    ),
    [],
  );
  const empty = (
    <QueryState
      query={lists}
      isEmpty={(items) => items.length === 0}
      skeleton={
        <View className="gap-3">
          <ListCardSkeleton />
          <ListCardSkeleton />
        </View>
      }
      empty={<EmptyState icon="layout-list" title={listLabels.noLists} action={<Button icon="plus" title={listLabels.create} onPress={onCreate} />} />}
    >
      {() => null}
    </QueryState>
  );
  return <PageList data={lists.data ?? []} renderItem={render} keyExtractor={listKey} ListEmptyComponent={empty} />;
}
