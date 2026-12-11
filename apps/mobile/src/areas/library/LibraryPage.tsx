import { useMemo, useState, type ReactNode } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { keys, useClientSession } from '@clube-do-jogo/client';
import { LIBRARY_TABS, libraryLabels, libraryTabOf, listPath, type LibraryTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { openRegistroPick } from '@/shell/registro-pick';
import { IconButton } from '@/ui/button';
import { TabScreen } from '@/ui/screen';
import { AddToShelfSheet, LibraryShelves } from './LibraryGames';
import { LibraryDiary } from './LibraryDiary';
import { LibraryLists } from './LibraryLists';
import { ListEditorSheet } from './list-parts';

export function LibraryPage() {
  const params = useLocalSearchParams<{ aba?: string }>();
  const { userId } = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const tab = libraryTabOf(params.aba);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  const add: Record<LibraryTab, () => void> = { jogos: () => setAdding(true), diario: openRegistroPick, listas: () => setCreating(true) };
  const again = (...queryKeys: QueryKey[]) => () => Promise.all(queryKeys.map((queryKey) => queryClient.refetchQueries({ queryKey })));
  const me = userId ?? '';
  const refresh: Record<LibraryTab, () => Promise<unknown>> = {
    jogos: again(keys.shelves(session), keys.favorites(session)),
    diario: again(keys.logs(session, me), keys.stats(session, me)),
    listas: again(keys.lists(session, me)),
  };
  const content = useMemo<Record<LibraryTab, ReactNode>>(
    () => ({
      jogos: <LibraryShelves onAdd={() => setAdding(true)} />,
      diario: <LibraryDiary />,
      listas: <LibraryLists onCreate={() => setCreating(true)} />,
    }),
    [],
  );

  return (
    <>
      <TabScreen
        title={libraryLabels.title}
        trailing={<IconButton icon="plus" label={libraryLabels.add[tab]} variant="tinted" onPress={add[tab]} />}
        label={libraryLabels.tabs}
        value={tab}
        onChange={(next) => router.setParams({ aba: next === 'jogos' ? undefined : next })}
        tabs={LIBRARY_TABS.map((value) => ({ value, label: libraryLabels.tab[value], list: value !== 'jogos', onRefresh: refresh[value], content: content[value] }))}
      />
      <AddToShelfSheet list="all" open={adding} onClose={() => setAdding(false)} />
      <ListEditorSheet open={creating} onClose={() => setCreating(false)} onSaved={(list) => go(listPath(list.id))} />
    </>
  );
}
