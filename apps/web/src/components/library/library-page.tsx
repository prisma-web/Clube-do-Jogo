"use client";

import { useRef } from "react";
import { Plus } from "lucide-react";
import { LIBRARY_TABS, libraryHref, libraryLabels, libraryListOf, libraryListTitle, listPath } from "@clube-do-jogo/domain";
import { ListEditorSheet } from "@/components/diary/lists";
import { personal } from "@/components/diary/scope";
import { openRegistroSheet } from "@/components/registros/registro-store";
import { IconButton } from "@/components/ui/button";
import { BackLink, Page, PageHeader } from "@/components/ui/page";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useNav } from "@/hooks/use-nav-target";
import { useUrlDialog, useUrlParams } from "@/hooks/use-url-state";
import { LibraryDiary } from "./library-diary";
import { LibraryFullList, LibraryShelves } from "./library-games";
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
  const nav = useNav();
  const [tab, setTab] = useLibraryTab();
  const creatingList = useUrlDialog("nova-lista");
  const params = useUrlParams();
  const list = tab === "jogos" ? libraryListOf({ lista: params.get("lista"), status: params.get("status"), favoritos: params.get("favoritos") }) : null;
  const saved = useRef<string | null>(null);
  const openSaved = () => {
    const to = saved.current;
    saved.current = null;
    if (to) nav.push(to);
  };
  return (
    <Page width="lg" className="space-y-4 min-[900px]:max-w-[var(--page-max)] min-[900px]:space-y-6">
      <PageHeader
        title={libraryLabels.title}
        className="max-[899px]:sr-only"
        trailing={
          <div className="max-[899px]:hidden">
            <LibraryAddButton />
          </div>
        }
      />
      {list ? (
        <div className="min-h-[60svh] space-y-4">
          <div className="flex items-center gap-2">
            <BackLink fallbackHref={libraryHref()} />
            <h2 className="font-display min-w-0 truncate text-title3 text-label">{libraryListTitle(list)}</h2>
          </div>
          <LibraryFullList key={list} list={list} />
        </div>
      ) : (
        <>
          <TabBar id="biblioteca" label={libraryLabels.tabs} value={tab} onChange={setTab} options={TAB_OPTIONS} className="flex w-full sm:max-w-md" />
          <TabPanel id="biblioteca" tabs={LIBRARY_TABS} value={tab} onChange={setTab} className="min-h-[60svh] space-y-4">
            {(shown) =>
              shown === "jogos" ? <LibraryShelves /> : shown === "diario" ? <LibraryDiary /> : <LibraryLists onCreate={() => creatingList.show()} />
            }
          </TabPanel>
        </>
      )}
      <ListEditorSheet
        open={creatingList.open}
        onOpenChange={(open) => (open ? creatingList.show() : creatingList.closeThen(() => queueMicrotask(openSaved)))}
        onSaved={(list) => {
          saved.current = listPath(list.id);
          nav.prefetch(saved.current);
        }}
      />
    </Page>
  );
});
