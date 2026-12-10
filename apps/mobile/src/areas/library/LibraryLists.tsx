import { View } from 'react-native';
import { useLists } from '@clube-do-jogo/client';
import { listLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ListCard, ListCardSkeleton } from '@/components/ListCard';
import { Button } from '@/ui/button';
import { EmptyState, QueryState } from '@/ui/feedback';

export function LibraryLists({ onCreate }: { onCreate: () => void }) {
  const { userId } = useApp();
  const lists = useLists(userId);
  return (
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
      {(items) => (
        <View className="gap-3">
          {items.map((list) => (
            <ListCard key={list.id} list={list} />
          ))}
        </View>
      )}
    </QueryState>
  );
}
