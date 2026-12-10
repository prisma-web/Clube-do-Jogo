import { useState } from 'react';
import { View } from 'react-native';
import { useListMembershipActions, useListMemberships, useLists } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import { addToListLabels, countGames, gameMenuLabels, listLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ListEditorSheet } from '@/areas/library/list-parts';
import { Icon, Text, haptic } from '@/ui/base';
import { EmptyState, ListSkeleton, QueryState, Skeleton } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { Poster } from '@/ui/media';
import { box } from '@/ui/overlayStore';
import { Sheet } from '@/ui/sheet';

type Request = { game: DiaryGame; open: boolean; creating: boolean; seq: number };
const request = box<Request | null>(null);

export function useAddToList() {
  return (game: DiaryGame) => request.set({ game, open: true, creating: false, seq: (request.get()?.seq ?? 0) + 1 });
}

function update(seq: number, patch: Partial<Request>) {
  const now = request.get();
  if (now && now.seq === seq) request.set({ ...now, ...patch });
}

function Mark({ on }: { on: boolean }) {
  return (
    <View className={`size-7 items-center justify-center rounded-full ${on ? 'bg-accent-solid' : 'bg-fill-3'}`}>
      <Icon name={on ? 'check' : 'plus'} size={16} strokeWidth={on ? 2.6 : 2.4} color={on ? 'accent-fg' : 'label-2'} />
    </View>
  );
}

function AddToListBody({ current }: { current: Request }) {
  const { game, seq } = current;
  const { userId } = useApp();
  const lists = useLists(current.open ? userId : null);
  const memberships = useListMemberships(game.id, current.open);
  const { toggle, addToNew } = useListMembershipActions(game);
  const [newList, setNewList] = useState(false);
  const member = new Set((memberships.data ?? []).map((item) => item.list_id));

  return (
    <>
      <Sheet
        open={current.open && !newList}
        onClose={() => update(seq, { open: false })}
        title={gameMenuLabels.list}
        description={game.title}
        onClosed={() => {
          if (newList) update(seq, { creating: true });
          else if (!request.get()?.open && request.get()?.seq === seq) request.set(null);
        }}
      >
        <View className="gap-4">
          <ListSection>
            <ListRow onPress={() => setNewList(true)} chevron={false} leading={<Icon name="plus" size={20} color="accent-text" />} title={<Text className="text-body text-accent-text">{listLabels.newTitle}</Text>} />
          </ListSection>
          <QueryState
            query={lists}
            errorTitle={addToListLabels.loadFailed}
            skeleton={<ListSkeleton rows={3} />}
            isEmpty={(data) => data.length === 0}
            empty={<EmptyState icon="list-plus" title={addToListLabels.empty} />}
          >
            {(data) => (
              <ListSection title={addToListLabels.yourLists}>
                {data.map((list) => {
                  const has = member.has(list.id);
                  const cover = list.covers[0];
                  return (
                    <ListRow
                      key={list.id}
                      selected={has}
                      chevron={false}
                      onPress={
                        memberships.data
                          ? () => {
                              haptic.tick();
                              void toggle(list);
                            }
                          : undefined
                      }
                      leading={cover ? <Poster src={cover.image_url} title={cover.title} thumb width={36} /> : <View className="aspect-[3/4] w-9 rounded-[6px] bg-fill-3" />}
                      title={list.title}
                      subtitle={countGames(list.item_count)}
                      trailing={memberships.data ? <Mark on={has} /> : memberships.isError ? null : <Skeleton className="size-7 rounded-full" />}
                    />
                  );
                })}
              </ListSection>
            )}
          </QueryState>
        </View>
      </Sheet>
      <ListEditorSheet
        open={current.creating}
        onClose={() => {
          setNewList(false);
          update(seq, { creating: false });
        }}
        onSaved={(list) => void addToNew(list)}
      />
    </>
  );
}

export function AddToListSheet() {
  const current = request.useValue();
  if (!current) return null;
  return <AddToListBody key={current.seq} current={current} />;
}
