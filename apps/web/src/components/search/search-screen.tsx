"use client";

import { useEffect, useRef } from "react";
import { Page } from "@/components/ui/page";
import { SearchField } from "@/components/ui/search-field";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useDesktop } from "@/hooks/use-desktop";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { AllResults } from "./all-results";
import { SEARCH_KINDS, type SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { searchKindLabels, type Game } from "@clube-do-jogo/domain";
import { DesktopSearch } from "./desktop-search";
import { GamesResults } from "./games-results";
import { ListsResults } from "./lists-results";
import { PeopleResults } from "./people-results";
import { KIND_OPTIONS, ViewToggle } from "./search-controls";
import { useSearchText } from "./use-search-text";
import { scrollToPageTop } from "@/lib/scroll-restoration";

const KINDS = searchKindLabels;

export function SearchScreen({ seed }: { seed: readonly Game[] | null }) {
  const [kind] = useTabParam("em", SEARCH_KINDS, "jogos");
  const { text, setText, search } = useSearchText();
  const field = useRef<HTMLInputElement>(null);
  const params = useUrlParams();
  const focusField = params.has("buscar");
  useEffect(() => {
    if (!focusField) return;
    queueMicrotask(() => {
      field.current?.focus();
      replaceUrlParams({ buscar: null });
    });
  }, [focusField]);

  const changeKind = (next: SearchKind) =>
    replaceUrlParams({ em: next === "jogos" ? null : next, console: null, genero: null, ano: null, ordem: null });
  const openKind = (next: SearchKind) => {
    changeKind(next);
    scrollToPageTop();
  };
  const { field: label, placeholder } = KINDS[kind];
  const desktop = useDesktop();
  if (desktop)
    return <DesktopSearch field={field} kind={kind} text={text} search={search} onText={setText} onKind={changeKind} openKind={openKind} seed={seed} />;

  return (
    <Page width="lg" className="space-y-4 min-[900px]:invisible">
      <h1 className="sr-only">Buscar</h1>
      <div className="flex items-center gap-2">
        <SearchField ref={field} label={label} placeholder={placeholder} value={text} onValueChange={setText} containerClassName="flex-1" />
        {(kind === "jogos" || kind === "tudo") && <ViewToggle />}
      </div>
      <TabBar id="buscar" label="Buscar em" value={kind} onChange={changeKind} options={KIND_OPTIONS} className="flex w-full sm:max-w-md" />
      <TabPanel id="buscar" tabs={SEARCH_KINDS} value={kind} onChange={changeKind} className="min-h-[60svh] space-y-4">
        {(shown) => (
          <>
            {shown === "jogos" && <GamesResults search={search} onKind={openKind} seed={seed} />}
            {shown === "tudo" && <AllResults search={search} onKind={openKind} />}
            {shown === "listas" && <ListsResults search={search} />}
            {shown === "pessoas" && <PeopleResults search={search} />}
          </>
        )}
      </TabPanel>
    </Page>
  );
}
