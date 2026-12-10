import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { keys, useClientSession, useListActions, useRegistroActions } from '@clube-do-jogo/client';
import type { DiaryGame, ListSummary } from '@clube-do-jogo/data';
import { countGames, DIARY_VISIBILITY_HINTS, DIARY_VISIBILITY_LABELS, diaryErrorMessage, LIST_DESCRIPTION_MAX_LENGTH, LIST_TITLE_MAX_LENGTH, listLabels, listPath, type DiaryVisibility, type GameList } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Segmented, Switch } from '@/ui/controls';
import { Skeleton } from '@/ui/feedback';
import { TextArea, TextField } from '@/ui/fields';
import { ListRow, ListSection } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Sheet } from '@/ui/sheet';

const visibilityIcons: Record<DiaryVisibility, IconName> = { public: 'globe', followers: 'users-round', private: 'lock' };

export function VisibilityTag({ visibility }: { visibility: DiaryVisibility }) {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name={visibilityIcons[visibility]} size={14} color="label-2" />
      <Text className="text-footnote text-label-2">{DIARY_VISIBILITY_LABELS[visibility]}</Text>
    </View>
  );
}

export function RankedTag() {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name="list-ordered" size={14} color="label-2" />
      <Text className="text-footnote text-label-2">{listLabels.rankedTag}</Text>
    </View>
  );
}

export function CoverStrip({ covers }: { covers: readonly DiaryGame[] }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="flex-row">
      {Array.from({ length: 5 }, (_, index) => {
        const game = covers[index];
        return (
          <View key={game?.id ?? index} style={{ zIndex: 5 - index, width: '22%', marginLeft: index > 0 ? '-2.5%' : 0 }} className="rounded-[10px] border-2 border-bg-2">
            {game ? <Poster src={game.image_url} title={game.title} thumb className="w-full" /> : <View className="aspect-[3/4] w-full rounded-[8px] border-hairline border-separator bg-bg-3" />}
          </View>
        );
      })}
    </View>
  );
}

export function ListCard({ list, owner }: { list: ListSummary; owner?: string | null }) {
  return (
    <Press feedback="scale" label={list.title} onPress={() => go(listPath(list.id))} className="rounded-card bg-surface-card p-3">
      <CoverStrip covers={list.covers} />
      <Text numberOfLines={1} className="mt-3 text-headline">
        {list.title}
      </Text>
      <View className="mt-0.5 min-w-0 flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {owner ? (
          <Text numberOfLines={1} className="text-footnote text-label-2">
            {owner}
          </Text>
        ) : null}
        <Text className="tabular text-footnote text-label-2">{countGames(list.item_count)}</Text>
        {list.ranked ? <RankedTag /> : null}
        <VisibilityTag visibility={list.visibility} />
      </View>
    </Press>
  );
}

export function ListCardSkeleton() {
  return (
    <View accessibilityElementsHidden className="rounded-card bg-surface-card p-3">
      <View className="flex-row">
        {[0, 1, 2, 3, 4].map((index) => (
          <View key={index} style={{ width: '22%', marginLeft: index > 0 ? '-2.5%' : 0 }}>
            <Skeleton className="aspect-[3/4] w-full rounded-[8px]" />
          </View>
        ))}
      </View>
      <Skeleton className="mt-3 h-[1.375rem] w-3/5" />
      <Skeleton className="mt-1 h-4 w-2/5" />
    </View>
  );
}

export function VisibilityField({ value, onChange, label = 'Quem pode ver' }: { value: DiaryVisibility; onChange: (value: DiaryVisibility) => void; label?: string }) {
  return (
    <View className="min-w-0">
      <Text className="mb-1.5 px-1 text-footnote font-medium text-label-2">{label}</Text>
      <Segmented label={label} value={value} onChange={onChange} options={(Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[]).map((option) => ({ value: option, label: DIARY_VISIBILITY_LABELS[option] }))} />
      <Text className="mt-1.5 px-1 text-footnote text-label-2">{DIARY_VISIBILITY_HINTS[value]}</Text>
    </View>
  );
}

function usePreferredVisibility(enabled: boolean) {
  const session = useClientSession();
  const registros = useRegistroActions();
  return useQuery<DiaryVisibility>({
    queryKey: keys.visibility(session),
    enabled: enabled && session.ready,
    queryFn: () => registros.defaultVisibility(),
    staleTime: 300_000,
  });
}

function ListForm({ list, title, setTitle, description, setDescription, ranked, setRanked, visibility, setChoice, error }: ReturnType<typeof useListForm> & { list?: GameList | null }) {
  return (
    <View className="gap-5 pb-2">
      {error ? (
        <View className="rounded-card bg-sys-red/15 px-4 py-3">
          <Text className="text-subhead text-sys-red">{error}</Text>
        </View>
      ) : null}
      <TextField label={listLabels.titleField} value={title} onChangeText={setTitle} maxLength={LIST_TITLE_MAX_LENGTH} placeholder={listLabels.titlePlaceholder} autoFocus={!list} returnKeyType="done" />
      <TextArea label={listLabels.descriptionField} value={description} onChangeText={setDescription} maxLength={LIST_DESCRIPTION_MAX_LENGTH} placeholder={listLabels.descriptionPlaceholder} />
      <ListSection footer={listLabels.rankedHint}>
        <ListRow title={listLabels.ranked} trailing={<Switch value={ranked} onChange={setRanked} label={listLabels.ranked} />} />
      </ListSection>
      <VisibilityField value={visibility} onChange={setChoice} />
    </View>
  );
}

function useListForm(list: GameList | null | undefined, onDone: (list: GameList) => void) {
  const actions = useListActions();
  const preferred = usePreferredVisibility(!list);
  const [title, setTitle] = useState(list?.title ?? '');
  const [description, setDescription] = useState(list?.description ?? '');
  const [ranked, setRanked] = useState(list?.ranked ?? false);
  const [choice, setChoice] = useState<DiaryVisibility | null>(list?.visibility ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const visibility = choice ?? preferred.data ?? 'public';
  const dirty = title !== (list?.title ?? '') || description !== (list?.description ?? '') || ranked !== (list?.ranked ?? false) || choice !== (list?.visibility ?? null);

  async function submit() {
    const input = { title: title.trim(), description: description.trim() || null, ranked, visibility };
    if (!input.title) return setError(listLabels.titleRequired);
    setError('');
    setBusy(true);
    try {
      if (list) {
        await actions.editList(list, input);
        onDone({ ...list, ...input });
      } else onDone(await actions.addList(input));
    } catch (failure) {
      setError(diaryErrorMessage(failure, listLabels.saveFailed));
    } finally {
      setBusy(false);
    }
  }
  return { title, setTitle, description, setDescription, ranked, setRanked, visibility, setChoice, error, busy, dirty, submit };
}

function ListEditor({ list, onClose, onSaved, onClosed, open }: { open: boolean; onClose: () => void; list?: GameList | null; onSaved?: (list: GameList) => void; onClosed: () => void }) {
  const form = useListForm(list, (saved) => {
    onClose();
    onSaved?.(saved);
  });
  return (
    <Sheet
      open={open}
      onClose={() => !form.busy && onClose()}
      onClosed={onClosed}
      title={list ? listLabels.editTitle : listLabels.newTitle}
      dirty={form.dirty && !form.busy}
      trailing={<Button size="sm" title={list ? listLabels.saveAction : listLabels.createAction} loading={form.busy} onPress={() => void form.submit()} />}
    >
      <ListForm list={list} {...form} />
    </Sheet>
  );
}

export function ListEditorSheet({ open, onClose, list, onSaved }: { open: boolean; onClose: () => void; list?: GameList | null; onSaved?: (list: GameList) => void }) {
  const [round, setRound] = useState(0);
  return <ListEditor key={`${list?.id ?? 'new'}:${round}`} open={open} onClose={onClose} list={list} onSaved={onSaved} onClosed={() => setRound((n) => n + 1)} />;
}
