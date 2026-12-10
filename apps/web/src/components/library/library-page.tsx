"use client";

import { useRef } from "react";
import { Plus } from "lucide-react";
import { LIBRARY_TABS, libraryLabels, listPath } from "@clube-do-jogo/domain";
import { ListEditorSheet } from "@/components/diary/lists";
import { personal } from "@/components/diary/scope";
import { openRegistroSheet } from "@/components/registros/registro-store";
import { IconButton } from "@/components/ui/button";
import { Page, PageHeader } from "@/components/ui/page";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useAppRouter } from "@/hooks/use-app-router";
import { useUrlDialog } from "@/hooks/use-url-state";
import { LibraryDiary } from "./library-diary";
import { LibraryGames } from "./library-games";
import { LibraryLists } from "./library-lists";

const TAB_OPTIONS = LIBRARY_TABS.map((value) => ({ value, label: libraryLabels.tab[value] }));

function useLibraryTab() {
  return useTabParam("aba", LIBRARY_TABS, "jogos");
}

export function LibraryAddButton() {
  const [tab] = useLibraryTab();
  const addingGame = useUrlDialog("adicionar-jogo");
  const creatingList = useUrlDialog("nova-lista");
  const add = () => {
    if (tab === "jogos") addingGame.show();
    else if (tab === "diario") openRegistroSheet({ kind: "pick" });
    else creatingList.show();
  };
  return (
    <IconButton label={libraryLabels.add[tab]} variant="tinted" onClick={add}>
      <Plus />
    </IconButton>
  );
}

export const LibraryPage = personal(function LibraryPage() {
  const router = useAppRouter();
  const [tab, setTab] = useLibraryTab();
  const creatingList = useUrlDialog("nova-lista");
  const saved = useRef<string | null>(null);
  const openSaved = () => {
    const to = saved.current;
    saved.current = null;
    if (to) router.push(to);
  };
  return (
    <Page width="lg" className="space-y-4">
      <PageHeader
        title={libraryLabels.title}
        className="max-[899px]:sr-only"
        trailing={
          <div className="max-[899px]:hidden">
            <LibraryAddButton />
          </div>
        }
      />
      <TabBar id="biblioteca" label={libraryLabels.tabs} value={tab} onChange={setTab} options={TAB_OPTIONS} className="flex w-full sm:max-w-md" />
      <TabPanel id="biblioteca" tabs={LIBRARY_TABS} value={tab} className="min-h-[60svh] space-y-4">
        {(shown) =>
          shown === "jogos" ? <LibraryGames /> : shown === "diario" ? <LibraryDiary /> : <LibraryLists onCreate={() => creatingList.show()} />
        }
      </TabPanel>
      <ListEditorSheet
        open={creatingList.open}
        onOpenChange={(open) => (open ? creatingList.show() : creatingList.closeThen(() => queueMicrotask(openSaved)))}
        onSaved={(list) => {
          saved.current = listPath(list.id);
        }}
      />
    </Page>
  );
});
