"use client";

import { LayoutList, Plus } from "lucide-react";
import { ListCard, ListCardSkeleton, ListGrid, useLists } from "@/components/diary/lists";
import { useDiary } from "@/components/diary/scope";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/ui/query-state";
import { listLabels } from "@clube-do-jogo/domain";

export function LibraryLists({ onCreate }: { onCreate: () => void }) {
  const { userId } = useDiary();
  const lists = useLists(userId);
  return (
    <QueryState
      query={lists}
      isEmpty={(items) => items.length === 0}
      skeleton={
        <ListGrid>
          <ListCardSkeleton />
          <ListCardSkeleton />
        </ListGrid>
      }
      empty={
        <EmptyState
          icon={<LayoutList />}
          title={listLabels.noLists}
          action={
            <Button onClick={onCreate}>
              <Plus aria-hidden />
              {listLabels.create}
            </Button>
          }
        />
      }
    >
      {(items) => (
        <ListGrid>
          {items.map((list) => (
            <ListCard key={list.id} list={list} />
          ))}
        </ListGrid>
      )}
    </QueryState>
  );
}
