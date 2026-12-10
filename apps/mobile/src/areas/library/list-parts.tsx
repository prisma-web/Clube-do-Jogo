import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { keys, useClientSession, useListActions, useRegistroActions } from '@clube-do-jogo/client';
import { DIARY_VISIBILITY_HINTS, DIARY_VISIBILITY_LABELS, diaryErrorMessage, LIST_DESCRIPTION_MAX_LENGTH, LIST_TITLE_MAX_LENGTH, listLabels, type DiaryVisibility, type GameList } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Segmented, Switch } from '@/ui/controls';
import { TextArea, TextField } from '@/ui/fields';
import { ListRow, ListSection } from '@/ui/list';
import { Sheet } from '@/ui/sheet';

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
