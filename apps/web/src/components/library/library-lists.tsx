"use client";

import { useState } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { LayoutList, Plus } from "lucide-react";
import { ListCard, ListCardSkeleton, ListEditorSheet, ListGrid, useLists } from "@/components/diary/lists";
import { personal, useDiary } from "@/components/diary/scope";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { listLabels, listPath } from "@clube-do-jogo/domain";

export const LibraryLists = personal(function LibraryLists() {
  const { userId } = useDiary();
  const router = useAppRouter();
  const lists = useLists(userId);
  const [creating, setCreating] = useState(false);
  return (
    <Page width="lg">
      <PageHeader
        title="Listas"
        back="/biblioteca"
        trailing={
          <IconButton label={listLabels.create} variant="tinted" onClick={() => setCreating(true)}>
            <Plus />
          </IconButton>
        }
      />
      <QueryState
        query={lists}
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
              <Button onClick={() => setCreating(true)}>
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
      <ListEditorSheet open={creating} onOpenChange={setCreating} onSaved={(list) => router.push(listPath(list.id))} />
    </Page>
  );
});
