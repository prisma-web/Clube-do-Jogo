"use client";

import { useState } from "react";
import { Check, ListPlus, Plus } from "lucide-react";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { ListEditorSheet, useLists } from "@/components/diary/lists";
import { personal, useDiary } from "@/components/diary/scope";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { countGames, diaryKeys, fetchListMemberships, type DiaryGame, type ListMembership, type ListSummary } from "@/lib/diary";

/**
 * "Adicionar a uma lista": the person's lists, each marked when it already has the game. Tapping
 * adds the game at the end of a list or takes it out (the toast offers "Desfazer"); "Nova lista"
 * creates one with the game in it.
 */
export const AddToListSheet = personal(function AddToListSheet({
  open,
  onOpenChange,
  game,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: DiaryGame;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const actions = useDiaryActions();
  const lists = useLists(open ? userId : null);
  const memberships = useStaleQuery<ListMembership[]>(
    diaryKeys.gameLists(game.id),
    () => (isDemo ? Promise.resolve([]) : fetchListMemberships(supabase, userId!, game.id)),
    Boolean(userId) && open,
  );
  const [creating, setCreating] = useState(false);
  const member = new Map((memberships.data || []).map((item) => [item.list_id, item]));
  const loading = lists.data === undefined || memberships.data === undefined;

  const mark = (listId: string, entry: ListMembership | null) =>
    memberships.setData((current) => [...(current || []).filter((item) => item.list_id !== listId), ...(entry ? [entry] : [])]);

  async function toggle(list: ListSummary) {
    const existing = member.get(list.id);
    if (existing) {
      mark(list.id, null);
      const removed = await actions.removeListItem(list, { game, position: existing.position, note: existing.note });
      if (!removed) mark(list.id, existing);
    } else {
      const entry = { list_id: list.id, position: list.item_count + 1, note: null };
      mark(list.id, entry);
      const added = await actions.addListItem(list, game);
      if (!added) mark(list.id, null);
    }
    void lists.refresh();
    void memberships.refresh();
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange} title="Adicionar a uma lista" description={game.title}>
        <div className="space-y-4">
          <ListSection>
            <ListRow
              onClick={() => setCreating(true)}
              leading={<Plus aria-hidden className="size-5 text-accent-text" />}
              title={<span className="text-accent-text">Nova lista</span>}
            />
          </ListSection>
          <DelayedSkeleton
            loading={loading && lists.status !== "error"}
            fallback={
              <div className="card space-y-px overflow-hidden">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={index} className="h-[3.75rem] w-full rounded-none" />
                ))}
              </div>
            }
          >
            {lists.status === "empty" ? (
              <EmptyState
                compact
                icon={<ListPlus />}
                title="Você ainda não tem listas"
              />
            ) : (
              <ListSection title="Suas listas">
                {(lists.data || []).map((list) => {
                  const has = member.has(list.id);
                  return (
                    <ListRow
                      key={list.id}
                      onClick={() => void toggle(list)}
                      selected={has}
                      leading={
                        list.covers[0] ? (
                          <Poster src={list.covers[0].image_url} title={list.covers[0].title} thumb className="w-9" />
                        ) : (
                          <span className="block aspect-[3/4] w-9 rounded-[6px] bg-bg-3" />
                        )
                      }
                      title={list.title}
                      subtitle={<span className="tabular">{countGames(list.item_count)}</span>}
                      // A mark, not a word: on a 360 px phone "Adicionar" / "Na lista" left the list's name a
                      // few letters long. The row's aria-pressed says the state to screen readers.
                      trailing={
                        has ? (
                          <span className="grid size-7 place-items-center rounded-full bg-accent-solid text-accent-fg">
                            <Check aria-hidden className="size-4" strokeWidth={2.6} />
                          </span>
                        ) : (
                          <span className="grid size-7 place-items-center rounded-full bg-fill-3 text-label-2">
                            <Plus aria-hidden className="size-4" strokeWidth={2.4} />
                          </span>
                        )
                      }
                    />
                  );
                })}
              </ListSection>
            )}
          </DelayedSkeleton>
        </div>
      </Sheet>
      <ListEditorSheet
        open={creating}
        onOpenChange={setCreating}
        onSaved={(list) => {
          mark(list.id, { list_id: list.id, position: 1, note: null });
          void actions.addListItem(list, game).then((added) => {
            if (!added) mark(list.id, null);
            void lists.refresh();
          });
        }}
      />
    </>
  );
});
