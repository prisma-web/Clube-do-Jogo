"use client";

import { useState } from "react";
import { Check, ListPlus, Plus } from "lucide-react";
import { useClientSession, useListMembershipActions, useListMemberships, useLists } from "@clube-do-jogo/client";
import { ListEditorSheet } from "@/components/diary/list-editor-sheet";
import { personal } from "@/components/diary/scope";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import type { DiaryGame } from "@clube-do-jogo/data";
import { addToListLabels, countGames, gameMenuLabels, listLabels } from "@clube-do-jogo/domain";

export const AddToListSheet = personal(function AddToListSheet({
  open,
  onOpenChange,
  game,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: DiaryGame;
}) {
  const { userId } = useClientSession();
  const actions = useListMembershipActions(game);
  const lists = useLists(open ? userId : null);
  const memberships = useListMemberships(game.id, open);
  const [creating, setCreating] = useState(false);
  const member = new Map((memberships.data || []).map((item) => [item.list_id, item]));
  const loading = lists.data === undefined || memberships.data === undefined;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange} title={gameMenuLabels.list} description={game.title}>
        <div className="space-y-4">
          <ListSection>
            <ListRow
              onClick={() => setCreating(true)}
              leading={<Plus aria-hidden className="size-5 text-accent-text" />}
              title={<span className="text-accent-text">{listLabels.newTitle}</span>}
            />
          </ListSection>
          <DelayedSkeleton
            loading={loading && !lists.error}
            fallback={
              <div className="card space-y-px overflow-hidden">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={index} className="h-[3.75rem] w-full rounded-none" />
                ))}
              </div>
            }
          >
            {lists.data?.length === 0 ? (
              <EmptyState
                compact
                icon={<ListPlus />}
                title={addToListLabels.empty}
              />
            ) : (
              <ListSection title={addToListLabels.yourLists}>
                {(lists.data || []).map((list) => {
                  const has = member.has(list.id);
                  return (
                    <ListRow
                      key={list.id}
                      onClick={() => void actions.toggle(list)}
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
        onSaved={(list) => void actions.addToNew(list)}
      />
    </>
  );
});
