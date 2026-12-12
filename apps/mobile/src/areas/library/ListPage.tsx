import { useMemo, useState } from 'react';
import { AccessibilityInfo, Share, View } from 'react-native';
import { useListActions, useListDetail } from '@clube-do-jogo/client';
import type { ListDetail, ListEntry } from '@clube-do-jogo/data';
import { countGames, LIST_ITEM_NOTE_MAX_LENGTH, listDeleteMessage, listLabels, listNoteCountLabel, listPath } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameCollectionList, GameDisplayMenu, GameRowBody, type GameEntry } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { go } from '@/lib/nav';
import { getMobileSiteUrl } from '@/platform';
import { Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { TextArea } from '@/ui/fields';
import { Card } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { confirm, toast } from '@/ui/overlayStore';
import { ListScreen, Screen } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { Sortable, SortableGrip } from '@/ui/sortable';
import { FollowButton } from '@/components/FollowButton';
import { GamePicker } from './GamePicker';
import { RankedTag, VisibilityTag } from '@/components/ListCard';
import { ListEditorSheet } from './list-parts';

const LISTS_HREF = '/biblioteca/listas';
const COMMUNITY_LISTS_HREF = '/jogos?em=listas';

function ListSkeleton() {
  return (
    <View accessibilityLabel={listLabels.loading} className="gap-5">
      <View className="gap-2.5">
        <Skeleton className="h-8 w-3/5" />
        <Skeleton className="h-5 w-2/5" />
        <Skeleton className="h-5 w-4/5" />
      </View>
      <Skeleton className="h-11 w-56 rounded-button" />
      <Card>
        {[0, 1, 2, 3, 4].map((index) => (
          <View key={index} className="min-h-[5.25rem] flex-row items-center gap-3 px-4 py-2.5">
            <Skeleton className="aspect-[3/4] w-12 rounded-[8px]" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3.5 w-3/4" />
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

function NoteSheet({ entry, onClose, onSave }: { entry: ListEntry | null; onClose: () => void; onSave: (entry: ListEntry, note: string | null) => void }) {
  const [last, setLast] = useState(entry);
  const [note, setNote] = useState(entry?.note ?? '');
  if (entry && entry !== last) {
    setLast(entry);
    setNote(entry.note ?? '');
  }
  const shown = entry ?? last;
  const save = () => {
    if (shown) onSave(shown, note.trim() || null);
    onClose();
  };
  return (
    <Sheet open={!!entry} onClose={onClose} title={listLabels.noteTitle} description={shown?.game.title} dirty={!!shown && note !== (shown.note ?? '')} trailing={<Button size="sm" title={listLabels.saveAction} onPress={save} />}>
      <TextArea label={listLabels.noteField} value={note} onChangeText={setNote} maxLength={LIST_ITEM_NOTE_MAX_LENGTH} placeholder={listLabels.notePlaceholder} hint={listNoteCountLabel(note.length, LIST_ITEM_NOTE_MAX_LENGTH)} autoFocus />
    </Sheet>
  );
}

function EditRows({ detail, onRemove, onReorder }: { detail: ListDetail; onRemove: (entry: ListEntry) => void; onReorder: (next: ListEntry[]) => void }) {
  const byId = new Map(detail.items.map((entry) => [entry.game.id, entry]));
  return (
    <Sortable
      items={detail.items.map((entry) => entry.game.id)}
      onOrderChange={(order) => onReorder(order.flatMap((id) => byId.get(id) ?? []))}
      renderItem={(id, index) => {
        const entry = byId.get(id);
        if (!entry) return <View />;
        return (
          <View className="min-h-[67px] flex-row items-center gap-3 py-1.5 pl-4 pr-4">
            <GameRowBody game={toRegistroGame(entry.game)} note={entry.note} rank={detail.list.ranked ? index + 1 : undefined} />
            <IconButton icon="x" variant="plain" label={`Remover ${entry.game.title} da lista`} onPress={() => onRemove(entry)} />
            <SortableGrip label={`Mover ${entry.game.title}`} />
          </View>
        );
      }}
    />
  );
}

function Detail({ detail, back, onRefresh }: { detail: ListDetail; back: string; onRefresh: () => Promise<unknown> }) {
  const { list, owner, items } = detail;
  const { userId } = useApp();
  const actions = useListActions();
  const own = !!userId && list.owner_id === userId;
  const [ordering, setOrdering] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [noteFor, setNoteFor] = useState<ListEntry | null>(null);
  const editMode = own && ordering && items.length > 0;
  const taken = useMemo(() => new Set(items.map((item) => item.game.id)), [items]);
  const byId = useMemo(() => new Map(items.map((item) => [item.game.id, item])), [items]);
  const entries = useMemo(
    () =>
      items.map<GameEntry>((entry, index) => ({
        game: toRegistroGame(entry.game),
        note: entry.note,
        rank: list.ranked ? index + 1 : undefined,
        extra: own
          ? [
              { key: 'note', label: entry.note ? listLabels.editNote : listLabels.addNote, short: listLabels.noteShort, icon: 'sticky-note', onPick: () => setNoteFor(entry) },
              { key: 'remove-item', label: listLabels.removeItem, short: listLabels.removeItemShort, icon: 'trash-2', onPick: () => void actions.removeListItem(list, entry) },
            ]
          : undefined,
      })),
    [items, list, own, actions],
  );

  const share = async () => {
    const site = getMobileSiteUrl() ?? 'https://clubedojogo.prismasoft.net';
    const url = `${site}${listPath(list.id)}`;
    await Share.share({ title: list.title, message: url, url }).catch(() => toast({ message: listLabels.shareFailed, tone: 'error' }));
  };

  const remove = async () => {
    const yes = await confirm({ title: listLabels.deleteTitle, message: listDeleteMessage(list.title), confirm: listLabels.deleteConfirm, destructive: true });
    if (yes && (await actions.removeList(list))) go(LISTS_HREF, { replace: true });
  };

  const header = (
    <>
      <View className="min-w-0">
        <View className="min-w-0 flex-row items-start justify-between gap-3">
          <Text accessibilityRole="header" display className="min-w-0 flex-1 text-title1">
            {list.title}
          </Text>
          {own ? (
            <IconButton
              icon="ellipsis"
              label={listLabels.options}
              disabled={editMode}
              menuOnTap
              menu={[
                { title: listLabels.editTitle, icon: 'pencil', onPress: () => setEditing(true) },
                list.visibility === 'public' && { title: listLabels.share, icon: 'share-2', onPress: () => void share() },
                '-',
                { title: listLabels.delete, icon: 'trash-2', destructive: true, onPress: () => void remove() },
              ]}
            />
          ) : null}
        </View>
        <View className="mt-2 min-w-0 flex-row flex-wrap items-center gap-x-3 gap-y-1.5">
          {owner ? (
            <Press feedback="none" label={own ? listLabels.you : `Perfil de ${owner.name}`} onPress={() => go(own ? '/perfil' : `/perfil/${owner.id}`)} className="min-w-0 flex-row items-center gap-2">
              <Avatar src={owner.avatar_url} crop={owner.avatar_crop} name={owner.name} size={24} />
              <Text numberOfLines={1} className="text-subhead">
                {own ? listLabels.you : owner.name}
              </Text>
            </Press>
          ) : null}
          <Text className="tabular text-footnote text-label-2">{countGames(items.length)}</Text>
          {list.ranked ? <RankedTag /> : null}
          <VisibilityTag visibility={list.visibility} />
        </View>
        {list.description ? <Text className="mt-3 text-callout text-label-2">{list.description}</Text> : null}
      </View>

      <View className="min-h-11 flex-row items-start gap-2">
        <View className="min-w-0 flex-1 flex-row flex-wrap gap-2">
          {editMode ? (
            <Button title={listLabels.reorderDone} onPress={() => setOrdering(false)} />
          ) : own ? (
            <>
              <Button variant="tinted" icon="plus" title={listLabels.addGame} onPress={() => setAdding(true)} />
              {items.length > 0 ? (
                <Button
                  variant="gray"
                  title={listLabels.reorder}
                  onPress={() => {
                    setOrdering(true);
                    AccessibilityInfo.announceForAccessibility(listLabels.reorderHint);
                  }}
                />
              ) : null}
            </>
          ) : (
            <>
              {owner ? <FollowButton userId={owner.id} name={owner.name} /> : null}
              {list.visibility === 'public' ? <Button variant="gray" icon="share-2" title={listLabels.share} onPress={() => void share()} /> : null}
            </>
          )}
        </View>
        {!editMode && items.length > 0 ? <GameDisplayMenu /> : null}
      </View>
      {editMode ? <EditRows detail={detail} onRemove={(entry) => void actions.removeListItem(list, entry)} onReorder={(next) => void actions.setListOrder(list, next, items)} /> : null}
    </>
  );

  return (
    <>
      <ListScreen back={back} onRefresh={onRefresh}>
        <GameCollectionList
          entries={editMode ? [] : entries}
          signedIn={!!userId}
          header={header}
          gap={20}
          empty={
            items.length ? null : (
              <Card>
                <EmptyState title={listLabels.empty} message={own ? listLabels.emptyOwn : listLabels.emptyOther} />
              </Card>
            )
          }
        />
      </ListScreen>
      {own ? (
        <Sheet open={adding} onClose={() => setAdding(false)} title={listLabels.addSheet} description={list.title} size="full">
          <GamePicker
            taken={taken}
            onPick={(game) => actions.addListItem(list, game, { quiet: true })}
            onRemove={(game) => {
              const entry = byId.get(game.id);
              return entry && actions.removeListItem(list, entry, { quiet: !entry.note });
            }}
          />
        </Sheet>
      ) : null}
      {own ? <ListEditorSheet open={editing} onClose={() => setEditing(false)} list={list} /> : null}
      {own ? <NoteSheet entry={noteFor} onClose={() => setNoteFor(null)} onSave={(entry, note) => void actions.setListItemNote(list, entry, note)} /> : null}
    </>
  );
}

export function ListPage({ listId }: { listId: string }) {
  const { userId } = useApp();
  const query = useListDetail(listId);
  const own = !!userId && query.data?.list.owner_id === userId;
  const back = own ? LISTS_HREF : COMMUNITY_LISTS_HREF;
  if (query.data) return <Detail detail={query.data} back={back} onRefresh={() => query.refetch()} />;
  return (
    <Screen back={back} onRefresh={() => query.refetch()}>
      {query.data === null ? (
        <EmptyState icon="list-x" title={listLabels.notFound} message={listLabels.notFoundMessage} action={<Button variant="tinted" title={listLabels.seeLists} onPress={() => go(COMMUNITY_LISTS_HREF)} />} />
      ) : query.error ? (
        <EmptyState icon="alert-circle" title={listLabels.loadFailed} message={query.error.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void query.refetch()} />} />
      ) : (
        <ListSkeleton />
      )}
    </Screen>
  );
}
