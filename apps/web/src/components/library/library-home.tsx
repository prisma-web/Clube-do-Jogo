"use client";

import { useState } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { BookOpen, ChevronRight, Gamepad2, LayoutList, NotebookPen, Plus } from "lucide-react";
import { GAME_STATUS_LABELS, shelvesByStatus, type GameStatus, type LibraryEntry } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { ListEditorSheet, useLists } from "@/components/diary/lists";
import { LogDetailSheet, useLogDetailUrl } from "@/components/diary/log-detail-sheet";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { DiaryRow } from "@/components/diary/parts";
import { useDiaryLogs, useProfileStats } from "@/components/diary/profile-diary-sections";
import { personal, useDiary } from "@/components/diary/scope";
import { GameCollection } from "@/components/game/game-card";
import { Button } from "@/components/ui/button";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Page } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { listPath, type DiaryGame } from "@/lib/diary";
import { useLibrary, useNotedGames } from "./use-library";

const SHELF_PREVIEW = 12;
const DIARY_PREVIEW = 5;
const HOME_SHELVES: ReadonlyArray<{ status: GameStatus; title: string }> = [
  { status: "playing", title: "Jogando agora" },
  { status: "want", title: GAME_STATUS_LABELS.want },
];

function Tile({ href, label, count, icon: Icon }: { href: string; label: string; count: number | undefined; icon: typeof BookOpen }) {
  return (
    <li>
      <Link
        href={href}
        className="card flex min-h-[4.25rem] items-center gap-3 px-3.5 py-2.5 transition-[background-color,transform] duration-150 hover:bg-fill-4 press:scale-[0.98]"
      >
        <Icon aria-hidden className="size-6 shrink-0 text-accent-text" />
        <span className="min-w-0">
          <span className="block truncate text-headline text-label">{label}</span>
          <span className="tabular block h-[1.125rem] text-footnote text-label-2">{count?.toLocaleString("pt-BR")}</span>
        </span>
      </Link>
    </li>
  );
}

function SectionTitle({ href, children }: { href: string; children: string }) {
  return (
    <h2 className="font-display text-title3 text-label">
      <Link href={href} className="inline-flex min-h-11 items-center gap-1 rounded-button">
        {children}
        <ChevronRight aria-hidden className="size-5 text-label-3" />
      </Link>
    </h2>
  );
}

function Shelf({ status, title, entries }: { status: GameStatus; title: string; entries: readonly LibraryEntry<DiaryGame>[] }) {
  return (
    <section aria-label={title}>
      <SectionTitle href={`/biblioteca/jogos?status=${status}`}>{title}</SectionTitle>
      <HorizontalScroller className="-mx-4 sm:mx-0" scrollerClassName="px-4 pb-1 sm:px-0" fade={24}>
        <GameCollection
          entries={entries.slice(0, SHELF_PREVIEW).map(({ game }) => ({ game }))}
          view="grid"
          showStatus={false}
          className="flex gap-x-3 sm:gap-x-3 [&>li]:w-[6.5rem] [&>li]:shrink-0 sm:[&>li]:w-32"
        />
      </HorizontalScroller>
    </section>
  );
}

function ShelfSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="mb-3 mt-2 h-6 w-36" />
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="aspect-[264/374] w-[6.5rem] shrink-0 sm:w-32" />
        ))}
      </div>
    </div>
  );
}

export const LibraryHome = personal(function LibraryHome() {
  const router = useAppRouter();
  const { userId } = useDiary();
  const { shelves, everything, entries } = useLibrary();
  const stats = useProfileStats(userId);
  const lists = useLists(userId);
  const noted = useNotedGames();
  const diary = useDiaryLogs(userId);
  const detail = useLogDetailUrl(diary.data?.entries);
  const [logging, setLogging] = useState(false);
  const [creating, setCreating] = useState(false);
  const byStatus = shelvesByStatus(entries);
  const recent = (diary.data?.entries || []).slice(0, DIARY_PREVIEW);

  return (
    <Page width="lg">
      <div className="flex flex-col gap-3 min-[900px]:gap-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display hidden text-large-title text-label min-[900px]:block">Biblioteca</h1>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="tinted" className="max-[899px]:w-full">
                <Plus aria-hidden />
                Adicionar
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem icon={<BookOpen />} onSelect={() => setLogging(true)}>
                Registrar um jogo
              </MenuItem>
              <MenuItem icon={<LayoutList />} onSelect={() => setCreating(true)}>
                Criar lista
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
        <nav aria-label="Biblioteca" className="max-[899px]:order-first">
          <ul className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-4">
            <Tile href="/biblioteca/jogos" label="Jogos" icon={Gamepad2} count={shelves.data && everything.length} />
            <Tile href="/biblioteca/diario" label="Diário" icon={BookOpen} count={stats.data?.visible ? stats.data.logs : undefined} />
            <Tile href="/biblioteca/listas" label="Listas" icon={LayoutList} count={lists.data?.length} />
            <Tile href="/biblioteca/anotacoes" label="Anotações" icon={NotebookPen} count={noted.data?.length} />
          </ul>
        </nav>
      </div>

      {!shelves.data && shelves.status === "loading" && <ShelfSkeleton />}
      {HOME_SHELVES.map(({ status, title }) => byStatus[status].length > 0 && <Shelf key={status} status={status} title={title} entries={byStatus[status]} />)}

      {recent.length > 0 && (
        <section aria-label="Últimos registros">
          <SectionTitle href="/biblioteca/diario">Últimos registros</SectionTitle>
          <ul className="card mt-1 divide-y divide-separator overflow-hidden">
            {recent.map((entry) => (
              <DiaryRow key={entry.id} entry={entry} onOpen={() => detail.show(entry)} />
            ))}
          </ul>
        </section>
      )}

      <LogDetailSheet entry={detail.entry} onClose={detail.close} />
      <LogGameSheet open={logging} onOpenChange={setLogging} game={null} />
      <ListEditorSheet open={creating} onOpenChange={setCreating} onSaved={(list) => router.push(listPath(list.id))} />
    </Page>
  );
});
