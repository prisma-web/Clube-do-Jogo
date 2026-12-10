import { useState, type ReactNode } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useDiaryLogs, useLibrary, useLists, useProfileStats } from '@clube-do-jogo/client';
import { LIBRARY_TABS, libraryLabels, libraryTabOf, listPath, type LibraryTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { openRegistroPick } from '@/shell/registro-pick';
import { IconButton } from '@/ui/button';
import { TabScreen } from '@/ui/screen';
import { AddToShelfSheet, LibraryGames } from './LibraryGames';
import { LibraryDiary } from './LibraryDiary';
import { LibraryLists } from './LibraryLists';
import { ListEditorSheet } from './list-parts';

export function LibraryPage() {
  const params = useLocalSearchParams<{ aba?: string }>();
  const { userId } = useApp();
  const tab = libraryTabOf(params.aba);
  const { shelves, favorites } = useLibrary();
  const stats = useProfileStats(userId);
  const lists = useLists(userId);
  const diary = useDiaryLogs(userId);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  const add: Record<LibraryTab, () => void> = { jogos: () => setAdding(true), diario: openRegistroPick, listas: () => setCreating(true) };
  const refresh: Record<LibraryTab, () => Promise<unknown>> = {
    jogos: () => Promise.all([shelves.refetch(), favorites.refetch()]),
    diario: () => Promise.all([diary.refetch(), stats.refetch()]),
    listas: () => lists.refetch(),
  };
  const content: Record<LibraryTab, ReactNode> = {
    jogos: <LibraryGames onAdd={add.jogos} />,
    diario: <LibraryDiary />,
    listas: <LibraryLists onCreate={add.listas} />,
  };

  return (
    <>
      <TabScreen
        title={libraryLabels.title}
        trailing={<IconButton icon="plus" label={libraryLabels.add[tab]} variant="tinted" onPress={add[tab]} />}
        switcher="segmented"
        label={libraryLabels.tabs}
        value={tab}
        onChange={(next) => router.setParams({ aba: next === 'jogos' ? undefined : next })}
        tabs={LIBRARY_TABS.map((value) => ({ value, label: libraryLabels.tab[value], onRefresh: refresh[value], content: content[value] }))}
      />
      <AddToShelfSheet open={adding} onClose={() => setAdding(false)} />
      <ListEditorSheet open={creating} onClose={() => setCreating(false)} onSaved={(list) => go(listPath(list.id))} />
    </>
  );
}
