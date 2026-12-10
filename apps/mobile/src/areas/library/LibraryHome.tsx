import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useDiaryLogs, useLibrary, useLists, useProfileStats } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import { GAME_STATUS_LABELS, listLabels, listPath, shelvesByStatus, type GameStatus, type LibraryEntry } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameCard } from '@/components/GameCard';
import { toRegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { go } from '@/lib/nav';
import { openRegistroPick } from '@/shell/registro-pick';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Screen } from '@/ui/screen';
import { DiaryRows } from './diary-parts';
import { ListEditorSheet } from './list-parts';

const SHELF_PREVIEW = 12;
const DIARY_PREVIEW = 5;
const HOME_SHELVES: ReadonlyArray<{ status: GameStatus; title: string }> = [
  { status: 'playing', title: GAME_STATUS_LABELS.playing },
  { status: 'want', title: GAME_STATUS_LABELS.want },
];

function Tile({ href, label, count, icon }: { href: string; label: string; count: number | undefined; icon: IconName }) {
  return (
    <Press feedback="scale" label={count === undefined ? label : `${label}, ${count}`} onPress={() => go(href)} className="flex-1">
      <Card className="min-h-[4.25rem] gap-1.5 px-3.5 py-2.5">
        <Icon name={icon} size={24} color="accent-text" />
        <View className="min-w-0">
          <Text numberOfLines={1} className="text-headline">
            {label}
          </Text>
          <Text className="tabular h-[1.125rem] text-footnote text-label-2">{count?.toLocaleString('pt-BR') ?? ''}</Text>
        </View>
      </Card>
    </Press>
  );
}

function SectionTitle({ href, children }: { href: string; children: string }) {
  return (
    <Press feedback="none" label={children} onPress={() => go(href)} className="min-h-11 flex-row items-center gap-1 self-start">
      <Text accessibilityRole="header" display className="text-title3">
        {children}
      </Text>
      <Icon name="chevron-right" size={20} color="label-3" />
    </Press>
  );
}

function Shelf({ status, title, entries }: { status: GameStatus; title: string; entries: readonly LibraryEntry<DiaryGame>[] }) {
  return (
    <View accessibilityLabel={title}>
      <SectionTitle href={`/biblioteca/jogos?status=${status}`}>{title}</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerClassName="gap-3 px-4 pb-1">
        {entries.slice(0, SHELF_PREVIEW).map(({ game }) => (
          <View key={game.id} className="w-[6.5rem]">
            <GameCard game={toRegistroGame(game)} signedIn showStatus={false} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function ShelfSkeleton() {
  return (
    <View accessibilityElementsHidden>
      <Skeleton className="mb-3 mt-2 h-6 w-36" />
      <View className="flex-row gap-3 overflow-hidden">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="aspect-[264/374] w-[6.5rem] shrink-0" />
        ))}
      </View>
    </View>
  );
}

export function LibraryHome() {
  const { userId } = useApp();
  const { shelves, entries, everything } = useLibrary();
  const stats = useProfileStats(userId);
  const lists = useLists(userId);
  const diary = useDiaryLogs(userId);
  const { edit } = useGameActions();
  const [creating, setCreating] = useState(false);
  const byStatus = shelvesByStatus(entries);
  const recent = (diary.data ?? []).slice(0, DIARY_PREVIEW);
  const refresh = () => Promise.all([shelves.refetch(), stats.refetch(), lists.refetch(), diary.refetch()]);

  return (
    <Screen back={false} onRefresh={refresh}>
      <View className="gap-3">
        <View accessibilityRole="menu" accessibilityLabel="Biblioteca" className="flex-row gap-3">
          <Tile href="/biblioteca/jogos" label="Jogos" icon="gamepad-2" count={shelves.data ? everything.length : undefined} />
          <Tile href="/biblioteca/diario" label="Diário" icon="book-open" count={stats.data?.visible ? stats.data.logs : undefined} />
          <Tile href="/biblioteca/listas" label="Listas" icon="layout-list" count={lists.data?.length} />
        </View>
        <Button
          block
          variant="tinted"
          icon="plus"
          title="Adicionar"
          menuOnTap
          menu={[
            { title: 'Registrar um jogo', icon: 'book-open', onPress: openRegistroPick },
            { title: listLabels.create, icon: 'layout-list', onPress: () => setCreating(true) },
          ]}
        />
      </View>

      {!shelves.data && shelves.isLoading ? <ShelfSkeleton /> : null}
      {HOME_SHELVES.map(({ status, title }) => (byStatus[status].length > 0 ? <Shelf key={status} status={status} title={title} entries={byStatus[status]} /> : null))}

      {recent.length > 0 ? (
        <View accessibilityLabel="Últimos registros">
          <SectionTitle href="/biblioteca/diario">Últimos registros</SectionTitle>
          <View className="mt-1">
            <DiaryRows entries={recent} onOpen={(entry) => void edit(toRegistroGame(entry.game), entry)} />
          </View>
        </View>
      ) : null}

      <ListEditorSheet open={creating} onClose={() => setCreating(false)} onSaved={(list) => go(listPath(list.id))} />
    </Screen>
  );
}
