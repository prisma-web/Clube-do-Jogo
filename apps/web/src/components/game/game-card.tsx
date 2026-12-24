"use client";

import { memo } from "react";
import { Ellipsis, Info } from "lucide-react";
import { GAME_STATUS_LABELS, openGameShortLabel, type GameStatus } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { statusIcons } from "@/components/diary/game-icons";
import { personal, useDiary } from "@/components/diary/scope";
import { useGameWarmup } from "@/components/game/game-link";
import { CoverCard } from "@/components/ui/cover-card";
import { holdList } from "@/components/ui/hold-list";
import { holdTriggerClass, type QuickMenu } from "@/components/ui/hold-press";
import { Poster } from "@/components/ui/poster";
import { useQuickMenu } from "@/components/ui/quick-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useDesktop } from "@/hooks/use-desktop";
import { useNavTarget } from "@/hooks/use-nav-target";
import { useGameView, type GameView } from "@/hooks/use-game-view";
import { useGradualList } from "@/hooks/use-gradual-list";
import type { DiaryGame } from "@clube-do-jogo/data";
import { gameHref } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { useGameMarks } from "@clube-do-jogo/client";
import { useGameMenu, type ExtraGameAction, type GameMenuSubject } from "./game-wheel";

export interface GameEntry {
  game: DiaryGame;
  listKey?: string;
  href?: string;
  coverOpensGame?: boolean;
  hideYear?: boolean;
  meta?: React.ReactNode;
  note?: string | null;
  rank?: number;
  actions?: readonly ExtraGameAction[];
}

const FIRST_PAINT = { grid: 8, list: 14 } as const;
const gridClass = "grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] sm:gap-x-4 sm:gap-y-6 min-[900px]:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]! min-[900px]:gap-x-[1.125rem]! min-[900px]:gap-y-8! min-[1800px]:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]!";
const rowsClass = "card divide-y divide-separator overflow-hidden";
const coverRadius = "rounded-[clamp(0px,calc(var(--r-card)-6px),12px)]";
const rowClass = "flex min-h-[67px] min-w-0 flex-1 items-center gap-3 py-[6px] pl-4";
const coverMark = "pointer-events-none absolute top-1.5 grid size-6 place-items-center rounded-full bg-black/65 text-white";

type ItemProps = {
  entry: GameEntry;
  status: GameStatus | null;
  favorite: boolean;
  showStatus: boolean;
  menu: ((subject: GameMenuSubject) => QuickMenu) | null;
  eager: boolean;
};

function useItem({ entry, status, favorite, menu }: ItemProps) {
  const { game } = entry;
  const page = useNavTarget(gameHref(game.id), { eager: false });
  const actions: readonly ExtraGameAction[] | undefined = entry.href
    ? [
        ...(entry.actions ?? []),
        { key: "open-game", label: openGameShortLabel, icon: <Info aria-hidden strokeWidth={2.1} />, onPick: page.go },
      ]
    : entry.actions;
  const spec = () => {
    if (!menu) return null;
    if (entry.href) page.prefetch();
    return menu({ game, status, favorite, extra: actions });
  };
  const options = { hold: "wheel", anchor: "pointer", key: "menu" } as const;
  const quick = useQuickMenu(spec, options);
  const coverQuick = useQuickMenu(spec, options);
  const hold = menu ? { ...quick, "aria-keyshortcuts": "Shift+F10" } : undefined;
  const warm = useGameWarmup();
  return {
    coverHold: menu ? { ...coverQuick, "aria-keyshortcuts": "Shift+F10" } : undefined,
    link: {
      href: entry.href ?? gameHref(game.id),
      draggable: false,
      ...hold,
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
        if (!entry.href) warm(game);
        hold?.onPointerDown?.(event);
      },
    },
    more: (className: string) =>
      menu && (
        <button
          type="button"
          aria-label={`Ações rápidas de ${game.title}`}
          aria-haspopup="menu"
          onClick={(event) => holdList.openFrom(menu({ game, status, favorite, extra: actions }), event.currentTarget)}
          className={cn(
            "grid place-items-center rounded-full text-label-3 outline-none transition-[color,background-color,opacity] duration-150 hover:bg-fill-3 hover:text-label focus-visible:bg-fill-3 focus-visible:text-label focus-visible:opacity-100 press:scale-90 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100",
            className,
          )}
        >
          <Ellipsis aria-hidden className="size-4" />
        </button>
      ),
  };
}

function StatusMark({ status, className, iconClassName }: { status: GameStatus; className?: string; iconClassName: string }) {
  const Icon = statusIcons[status];
  return (
    <span role="img" aria-label={`Status: ${GAME_STATUS_LABELS[status]}`} className={className}>
      <Icon aria-hidden className={iconClassName} strokeWidth={2.4} />
    </span>
  );
}

function RankPrefix({ rank }: { rank: number }) {
  return <span className="tabular max-[899px]:hidden">{rank}. </span>;
}

const GameCard = memo(function GameCard(props: ItemProps) {
  const { entry, status, showStatus } = props;
  const { game, hideYear, meta, note, rank } = entry;
  const { link, more, coverHold } = useItem(props);
  const poster = (
    <Poster
      src={game.image_url}
      title={game.title}
      eager={props.eager}
      gameId={entry.coverOpensGame ? game.id : undefined}
      linkProps={coverHold}
      phoneGrid
      className={cn(
        entry.coverOpensGame && holdTriggerClass,
        "aspect-[264/374] w-full min-[900px]:aspect-[2/3] shadow-[0_10px_22px_-12px_rgb(0_0_0/0.7),inset_0_0_0_0.5px_var(--separator)] transition-transform duration-200 press:scale-[0.97] [@media(hover:hover)]:motion-safe:group-hover:-translate-y-0.5",
        coverRadius,
      )}
    />
  );
  return (
    <li className="@container group relative min-w-0">
      {entry.coverOpensGame && poster}
      <Link {...link} className={cn(holdTriggerClass, "block", coverRadius)}>
        {!entry.coverOpensGame && poster}
        <span className="block pr-8 pt-2">
          <span className="line-clamp-2 text-footnote font-semibold leading-tight text-label [overflow-wrap:anywhere] min-[900px]:text-subhead min-[900px]:font-semibold min-[900px]:leading-tight">
            {rank && <RankPrefix rank={rank} />}
            {game.title}
          </span>
          <span className="mt-0.5 flex min-h-4 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-label-2 min-[900px]:mt-1 min-[900px]:text-footnote">
            {!hideYear && game.release_year ? <span className="tabular">{game.release_year}</span> : null}
            {meta}
          </span>
        </span>
        {note && <span className="note-quote mt-1 line-clamp-2 text-caption text-label-2 [overflow-wrap:anywhere] min-[900px]:mt-1.5 min-[900px]:text-footnote">{note}</span>}
      </Link>
      <span className="absolute -right-0.5 top-[calc(141.667cqw+0.25rem)] min-[900px]:right-0 min-[900px]:top-[calc(150cqw+0.25rem)]">{more("hit size-7")}</span>
      {rank && (
        <span className={cn(coverMark, "tabular left-1.5 text-footnote font-semibold min-[900px]:hidden")} aria-label={`Posição ${rank}`}>
          {rank}
        </span>
      )}
      {showStatus && status && <StatusMark status={status} className={cn(coverMark, "right-1.5")} iconClassName="size-3.5" />}
    </li>
  );
});

type RowParts = Omit<GameEntry, "href" | "actions" | "coverOpensGame">;

function GameRowCover({
  game,
  rank,
  coverLink,
  hold,
}: Pick<RowParts, "game" | "rank"> & { coverLink?: boolean; hold?: React.ComponentProps<typeof Poster>["linkProps"] }) {
  return (
    <>
      {rank && (
        <span className="tabular w-6 shrink-0 text-center text-headline text-label-2" aria-label={`Posição ${rank}`}>
          {rank}
        </span>
      )}
      <Poster
        src={game.image_url}
        title={game.title}
        thumb
        gameId={coverLink ? game.id : undefined}
        linkProps={hold}
        className={cn("w-[40px]", coverLink && holdTriggerClass)}
      />
    </>
  );
}

function GameRowText({ game, hideYear, meta, note }: Omit<RowParts, "rank">) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-subhead font-medium text-label">{game.title}</span>
      <span className="mt-0.5 flex h-[1.125rem] min-w-0 items-center gap-2 text-footnote text-label-2">
        {!hideYear && game.release_year ? <span className="tabular">{game.release_year}</span> : null}
        {meta}
      </span>
      {note && <span className="mt-0.5 line-clamp-2 text-footnote text-label-2 [overflow-wrap:anywhere]">{note}</span>}
    </span>
  );
}

export function GameRowBody({ coverLink, ...parts }: RowParts & { coverLink?: boolean }) {
  return (
    <>
      <GameRowCover game={parts.game} rank={parts.rank} coverLink={coverLink} />
      <GameRowText game={parts.game} hideYear={parts.hideYear} meta={parts.meta} note={parts.note} />
    </>
  );
}

const GameRow = memo(function GameRow(props: ItemProps) {
  const { entry, status, showStatus } = props;
  const { link, more, coverHold } = useItem(props);
  const split = entry.coverOpensGame;
  const cover = <GameRowCover game={entry.game} rank={entry.rank} coverLink={split} hold={split ? coverHold : undefined} />;
  return (
    <li className={cn("group relative flex items-center", split && "gap-3 pl-4 transition-colors duration-100 hover:bg-fill-4")}>
      {split && cover}
      <Link
        {...link}
        className={cn(holdTriggerClass, rowClass, split && "pl-0", "pr-12 outline-offset-[-2px] transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3")}
      >
        {!split && cover}
        <GameRowText
          game={entry.game}
          hideYear={entry.hideYear}
          note={entry.note}
          meta={
            <>
              {entry.meta}
              {showStatus && status && <StatusMark status={status} iconClassName="size-3.5" />}
            </>
          }
        />
      </Link>
      {more("absolute right-1 top-1/2 size-11 -translate-y-1/2")}
    </li>
  );
});

const SynopsisCard = memo(function SynopsisCard(props: ItemProps) {
  const { entry, status, showStatus } = props;
  const { game, hideYear, meta, note, rank } = entry;
  const { link, more } = useItem(props);
  return (
    <li className="min-w-0">
      <CoverCard game={game} coverClassName="w-[8.5rem]" className="h-[12.75rem]">
        <Link {...link} className={cn(holdTriggerClass, "block pr-6 after:absolute after:inset-0 after:rounded-[inherit]")}>
          <span className="line-clamp-2 text-headline leading-tight text-label [overflow-wrap:anywhere]">
            {rank && <RankPrefix rank={rank} />}
            {game.title}
          </span>
        </Link>
        <span className="mt-1 flex min-h-[1.125rem] min-w-0 shrink-0 items-center gap-2 text-footnote text-label-2">
          {!hideYear && game.release_year ? <span className="tabular">{game.release_year}</span> : null}
          {meta}
          {showStatus && status && <StatusMark status={status} iconClassName="size-3.5" />}
        </span>
        {game.description && (
          <span className={cn("mt-1.5 text-footnote text-label-2 [overflow-wrap:anywhere]", note ? "line-clamp-2" : "line-clamp-4")}>{game.description}</span>
        )}
        {note && <span className="note-quote mt-1.5 line-clamp-2 text-footnote text-label [overflow-wrap:anywhere]">{note}</span>}
        <span className="absolute right-1.5 top-2 z-10">{more("hit size-8")}</span>
      </CoverCard>
    </li>
  );
});

export const GameCollection = personal(function GameCollection({
  entries,
  view: fixed,
  showStatus = true,
  ordered,
  synopsis,
  eagerCovers = 0,
  className,
}: {
  entries: readonly GameEntry[];
  view?: GameView;
  showStatus?: boolean;
  ordered?: boolean;
  synopsis?: boolean;
  eagerCovers?: number;
  className?: string;
}) {
  const { userId } = useDiary();
  const [chosen] = useGameView();
  const view = fixed ?? chosen;
  const marks = useGameMarks();
  const menu = useGameMenu();
  const shown = useGradualList(entries, FIRST_PAINT[view]);
  const cards = useDesktop() && synopsis && view === "list";
  const Item = cards ? SynopsisCard : view === "list" ? GameRow : GameCard;
  const List = ordered ? "ol" : "ul";
  return (
    <List className={cn(cards ? "synopsis-grid" : view === "list" ? rowsClass : gridClass, className)}>
      {shown.map((entry, index) => (
        <Item
          key={entry.listKey ?? entry.game.id}
          entry={entry}
          status={marks.status.get(entry.game.id) ?? null}
          favorite={marks.favorites.has(entry.game.id)}
          showStatus={showStatus}
          menu={userId ? menu : null}
          eager={index < eagerCovers}
        />
      ))}
    </List>
  );
});

export function GameCollectionSkeleton({ count = 8 }: { count?: number }) {
  const [view] = useGameView();
  const items = Array.from({ length: count });
  if (view === "list")
    return (
      <ul aria-hidden className={rowsClass}>
        {items.map((_, index) => (
          <li key={index} className={rowClass}>
            <Skeleton className="aspect-[3/4] w-[40px] shrink-0 rounded-[8px]" />
            <span className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-1/4" />
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <ul aria-hidden className={gridClass}>
      {items.map((_, index) => (
        <li key={index}>
          <Skeleton className={cn("aspect-[264/374] w-full min-[900px]:aspect-[2/3]", coverRadius)} />
          <Skeleton className="mt-2 h-4 w-4/5" />
          <Skeleton className="mt-1 h-3.5 w-1/3" />
        </li>
      ))}
    </ul>
  );
}
