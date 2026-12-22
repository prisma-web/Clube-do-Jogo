"use client";

import { useState } from "react";
import { EyeOff } from "lucide-react";
import {
  countGames,
  formatAgo,
  gameScene,
  listLabels,
  listPath,
  profileLabels,
  type CommunityList,
  type CommunityLog,
  type HomeShelfEntry,
  type Game,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { CatalogImage } from "@/components/catalog-image";
import { profileHref } from "@/components/diary/parts";
import { Stars } from "@/components/diary/stars";
import { GameLink } from "@/components/game/game-link";
import { usePersonWarmup } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { CoverCard, CoverRow, CoverTint, EdgeCover } from "@/components/ui/cover-card";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CoverTiles, type Tile } from "./cover-tile";

export function DesktopSection({
  title,
  href,
  onMore,
  more,
  children,
}: {
  title: string;
  href?: string | null;
  onMore?: () => void;
  more?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <SectionTitle title={title} href={href} onMore={onMore} more={more} />
      {children}
    </section>
  );
}

const moreClass = "hit rounded-button text-subhead font-medium text-label-2 transition-colors hover:text-label";

export function SectionTitle({
  title,
  href,
  onMore,
  more = "Ver todos",
  className,
}: {
  title: string;
  href?: string | null;
  onMore?: () => void;
  more?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-3.5 flex items-center justify-between gap-3", className)}>
      <h2 className="font-display text-[1.1875rem] font-semibold leading-7 tracking-[-0.014em] text-label">{title}</h2>
      {href && (
        <Link href={href} aria-label={`${more}: ${title}`} className={moreClass}>
          {more}
        </Link>
      )}
      {onMore && (
        <button type="button" aria-label={`${more}: ${title}`} onClick={onMore} className={moreClass}>
          {more}
        </button>
      )}
    </div>
  );
}

export function Shelf({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <HorizontalScroller label={label} fade={0} className={cn("dh-shelf [--hs-arrow-inset:-0.75rem]", className)}>
      {children}
    </HorizontalScroller>
  );
}

export const shelfTile = ({ key, game, meta }: HomeShelfEntry): Tile => ({ key, game, meta: meta ?? game.release_year ?? null });

export function CoverShelf({ label, tiles }: { label: string; tiles: readonly Tile[] }) {
  return (
    <Shelf label={label}>
      <CoverTiles tiles={tiles} />
    </Shelf>
  );
}

function SceneCard({ game, meta }: { game: Game; meta: string | null }) {
  const [broken, setBroken] = useState(false);
  const scene = broken ? null : gameScene(game);
  return (
    <div className="dh-ring rounded-[calc(var(--r-card)-2px)]">
      <GameLink game={game} className="dh-scene">
        {scene ? (
          <CatalogImage src={scene} sizes="400px" alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
        ) : (
          <>
            <CoverTint src={game.image_url} sizes="120px" />
            <EdgeCover game={game} sizes="120px" className="absolute bottom-3.5 right-4 top-3.5 z-[2] aspect-[2/3] rounded-[8px] shadow-[0_10px_26px_rgb(0_0_0/0.6)]" />
          </>
        )}
        <span className={cn("scene-text absolute bottom-3.5 left-[1.125rem] z-[2]", scene ? "right-[1.125rem]" : "right-[44%]")}>
          <span className="line-clamp-2 text-title3 [overflow-wrap:anywhere]">{game.title}</span>
          {meta && <span className="tabular mt-0.5 block text-subhead text-white/85">{meta}</span>}
        </span>
      </GameLink>
    </div>
  );
}

export function SceneShelf({ label, games, entries }: { label: string; games: readonly Game[]; entries: readonly HomeShelfEntry[] }) {
  const meta = new Map(entries.map((entry) => [entry.key, entry.meta]));
  return (
    <Shelf label={label} className="dh-scenes">
      {games.map((game) => (
        <SceneCard key={game.id} game={game} meta={meta.get(game.id) ?? (game.release_year ? String(game.release_year) : null)} />
      ))}
    </Shelf>
  );
}

export type ReviewItem = Pick<CommunityLog, "id" | "user" | "game" | "created_at"> & { rating: number | null; review: string; spoiler: boolean };

function ReviewCard({ item, viewerId }: { item: ReviewItem; viewerId: string | null }) {
  const warm = usePersonWarmup();
  const [revealed, setRevealed] = useState(false);
  const masked = item.spoiler && !revealed && item.user.id !== viewerId;
  return (
    <CoverCard game={item.game} className="min-h-[11.625rem]">
      <GameLink game={item.game} className="text-headline text-label after:absolute after:inset-0 after:rounded-[inherit]">
        <span className="line-clamp-1 [overflow-wrap:anywhere]">{item.game.title}</span>
      </GameLink>
      <Stars rating={item.rating} size="sm" className="mt-1" />
      {masked ? (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="relative z-[1] my-2 flex items-center gap-2 self-start rounded-button text-subhead text-label-2 transition-colors hover:text-label"
        >
          <EyeOff aria-hidden className="size-4 shrink-0" />
          {profileLabels.spoilers}
          <span className="font-medium text-accent-text">{profileLabels.reveal}</span>
        </button>
      ) : (
        <p className="mb-2.5 mt-1.5 line-clamp-3 text-callout leading-snug text-label [overflow-wrap:anywhere]">{item.review}</p>
      )}
      <Link
        href={profileHref(item.user.id)}
        onPointerDown={() => warm(item.user)}
        className="relative z-[1] mt-auto flex min-w-0 max-w-full items-center gap-2 self-start text-footnote text-label-2"
      >
        <Avatar src={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} className="size-6 text-[9px]" />
        <span className="min-w-0 truncate">
          <strong className="font-semibold text-label">{item.user.name}</strong> · <time dateTime={item.created_at}>{formatAgo(item.created_at)}</time>
        </span>
      </Link>
    </CoverCard>
  );
}

export function ReviewCards({ items, viewerId, className }: { items: readonly ReviewItem[]; viewerId: string | null; className?: string }) {
  return (
    <div className={cn("dh-cards [--card-min:22rem]", className)}>
      {items.map((item) => (
        <ReviewCard key={item.id} item={item} viewerId={viewerId} />
      ))}
    </div>
  );
}

export function reviewItems(logs: readonly CommunityLog[]): ReviewItem[] {
  return logs.flatMap(({ id, user, game, created_at, log }) =>
    log.review ? [{ id, user, game, created_at, rating: log.rating, review: log.review, spoiler: log.spoiler }] : [],
  );
}

export function ListTiles({ lists, className }: { lists: readonly CommunityList[]; className?: string }) {
  return (
    <ul className={cn("dh-lists", className)}>
      {lists.map(({ id, list, user }) => (
        <li key={id} className="group relative min-w-0">
          <CoverRow
            covers={list.covers.map((cover) => ({ id: cover.game_id, title: cover.title, image_url: cover.image_url }))}
            className="transition-shadow duration-150 group-focus-within:shadow-[inset_0_0_0_2px_var(--label)] group-hover:shadow-[0_0_0_2px_var(--label)]"
          />
          <Link href={listPath(list.id)} className="mt-2.5 block outline-none after:absolute after:inset-0">
            <span className="block truncate text-callout font-semibold text-label">{list.title}</span>
          </Link>
          <p className="mt-0.5 truncate text-footnote text-label-2">
            {[user.name, countGames(list.item_count), list.ranked && listLabels.rankedTag].filter(Boolean).join(" · ")}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function ListTilesSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden className="dh-lists">
      {Array.from({ length: count }, (_, index) => (
        <div key={index}>
          <Skeleton className="aspect-[8/3] w-full rounded-[calc(var(--r-card)-2px)]" />
          <Skeleton className="mt-3 h-4 w-3/5" />
          <Skeleton className="mt-1.5 h-3.5 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function CoverGridSkeleton({ count = 18 }: { count?: number }) {
  return (
    <div aria-hidden className="dh-grid">
      {Array.from({ length: count }, (_, index) => (
        <CoverTileSkeleton key={index} />
      ))}
    </div>
  );
}

function CoverTileSkeleton() {
  return (
    <div>
      <Skeleton className="aspect-[2/3] w-full" />
      <Skeleton className="mt-3 h-4 w-4/5" />
      <Skeleton className="mt-1.5 h-3.5 w-1/3" />
    </div>
  );
}

export function ShelfSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="mb-4 h-6 w-36" />
      <div className="dh-shelf">
        <div className="flex gap-[var(--gap)] overflow-hidden">
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index} className="shrink-0 basis-[var(--item)]">
              <CoverTileSkeleton />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
