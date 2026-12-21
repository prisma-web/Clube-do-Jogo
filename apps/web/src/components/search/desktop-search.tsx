"use client";

import { useEffect, type RefObject } from "react";
import { searchKindLabels } from "@clube-do-jogo/domain";
import type { SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { SearchField } from "@/components/ui/search-field";
import { TabBar } from "@/components/ui/segmented";
import { tabIds } from "@/components/ui/tab-swipe";
import { AllResults } from "./all-results";
import { DesktopGames, GameFilterColumn, GameOrderMenu } from "./games-results";
import { ListFilterColumn, ListOrderMenu, ListsFound } from "./lists-results";
import { PeopleResults } from "./people-results";
import { KIND_OPTIONS, ViewToggle } from "./search-controls";
import { useGameFilters } from "./use-game-filters";

const TYPING = "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog']";

function useSlashFocus(field: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      if (document.querySelector("[role='dialog'][data-state='open']")) return;
      event.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [field]);
}

export function DesktopSearch({
  field,
  kind,
  text,
  search,
  onText,
  onKind,
  openKind,
}: {
  field: RefObject<HTMLInputElement | null>;
  kind: SearchKind;
  text: string;
  search: string;
  onText: (text: string) => void;
  onKind: (kind: SearchKind) => void;
  openKind: (kind: SearchKind) => void;
}) {
  useSlashFocus(field);
  const { announced } = useGameFilters(search);
  const { field: label, placeholder } = searchKindLabels[kind];
  const ids = tabIds("buscar", kind);
  const filters = kind === "listas" ? <ListFilterColumn /> : kind === "jogos" && !announced ? <GameFilterColumn search={search} /> : null;
  return (
    <div className="page-wide">
      <h1 className="sr-only">Buscar</h1>
      <div className="group relative">
        <SearchField
          ref={field}
          label={label}
          placeholder={placeholder}
          value={text}
          onValueChange={onText}
          aria-keyshortcuts="/"
          containerClassName="[&>svg]:left-5 [&>svg]:size-5 [&>button]:right-4"
          className="h-14 pl-[3.375rem] pr-14 text-title3 font-normal"
        />
        {!text && (
          <kbd
            aria-hidden
            className="pointer-events-none absolute right-5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-[6px] bg-fill-3 font-sans text-footnote text-label-2 group-focus-within:hidden"
          >
            /
          </kbd>
        )}
      </div>
      <div className="mb-6 mt-5 flex min-h-11 items-center gap-3">
        <TabBar id="buscar" label="Buscar em" value={kind} onChange={onKind} options={KIND_OPTIONS} className="-ml-0.5 mr-auto gap-1 bg-transparent p-0" />
        {kind === "jogos" && <GameOrderMenu search={search} />}
        {kind === "listas" && <ListOrderMenu />}
        {(kind === "jogos" || kind === "tudo") && <ViewToggle />}
      </div>
      <div className={filters ? "dh-search" : undefined}>
        {filters}
        <div key={kind} id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} className="min-h-[60svh] min-w-0">
          {kind === "jogos" && <DesktopGames search={search} onKind={openKind} />}
          {kind === "tudo" && <AllResults search={search} onKind={openKind} />}
          {kind === "listas" && <ListsFound search={search} />}
          {kind === "pessoas" && <PeopleResults search={search} />}
        </div>
      </div>
    </div>
  );
}
