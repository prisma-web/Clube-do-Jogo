import { useState } from 'react';
import { View } from 'react-native';
import { useLists } from '@clube-do-jogo/client';
import { listLabels, listPath } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, QueryState } from '@/ui/feedback';
import { Screen } from '@/ui/screen';
import { ListCard, ListCardSkeleton } from '@/components/ListCard';
import { ListEditorSheet } from './list-parts';

export function LibraryLists() {
  const { userId } = useApp();
  const lists = useLists(userId);
  const [creating, setCreating] = useState(false);
  return (
    <Screen title="Listas" back="/biblioteca" onRefresh={() => lists.refetch()} trailing={<IconButton icon="plus" label={listLabels.create} variant="tinted" onPress={() => setCreating(true)} />}>
      <QueryState
        query={lists}
        isEmpty={(items) => items.length === 0}
        skeleton={
          <View className="gap-3">
            <ListCardSkeleton />
            <ListCardSkeleton />
          </View>
        }
        empty={<EmptyState icon="layout-list" title={listLabels.noLists} action={<Button icon="plus" title={listLabels.create} onPress={() => setCreating(true)} />} />}
      >
        {(items) => (
          <View className="gap-3">
            {items.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </View>
        )}
      </QueryState>
      <ListEditorSheet open={creating} onClose={() => setCreating(false)} onSaved={(list) => go(listPath(list.id))} />
    </Screen>
  );
}
