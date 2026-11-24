"use client";

import { Plus } from "lucide-react";
import { FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { SectionHeader } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import type { FavoriteEntry } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { gameHref } from "./parts";

const coverRadius = "rounded-[calc(var(--r-card)-4px)]";
/** Lifted off the page: a soft long shadow plus a tight contact shadow. */
const coverDepth = "shadow-[0_16px_30px_-12px_rgb(0_0_0/0.6),0_2px_6px_rgb(0_0_0/0.22)]";

/**
 * Card width by how many cards are on the table. Phone widths follow the screen so every card is
 * visible at once (they overlap a little when four don't fit side by side); from `sm` up they have
 * room to spread.
 */
const cardWidth: Record<number, string> = {
  1: "[--card:min(46vw,11rem)] sm:[--card:13rem]",
  2: "[--card:min(40vw,10.5rem)] sm:[--card:12rem]",
  3: "[--card:min(31vw,9rem)] sm:[--card:11rem]",
  4: "[--card:min(28vw,8.25rem)] sm:[--card:10.5rem]",
};

/** Fan geometry of card `index` of `count`: tilt away from the middle, outer cards a little lower. */
function fan(index: number, count: number) {
  const offset = index - (count - 1) / 2;
  const tilt = count === 1 ? -2 : offset * (count === 2 ? 3 : 2.5);
  return {
    "--tilt": tilt,
    "--drop": offset * offset * 4,
    // Overlap only as much as needed to fit the row, never more than a normal gap apart.
    marginLeft: index ? `min(var(--gap), calc((100% - ${count} * var(--card)) / ${count - 1}))` : undefined,
  } as React.CSSProperties;
}

/** The fan is gentler where the cards have room (`--lean`). */
const row = "mt-2 flex justify-center px-1.5 pb-3 pt-1 sm:px-0 [--gap:0.75rem] [--lean:1] sm:justify-start sm:[--gap:1.25rem] sm:[--lean:0.5]";
const card =
  "relative w-[var(--card)] shrink-0 origin-bottom [transform:translateY(calc(var(--drop)*var(--lean)*1px))_rotate(calc(var(--tilt)*var(--lean)*1deg))] transition-transform duration-200 hover:z-10 hover:[transform:translateY(-6px)] focus-within:z-10 focus-within:[transform:translateY(-6px)] motion-reduce:transition-none";

/**
 * The profile favorites as a showcase right under the name: the covers laid out like a hand of
 * cards, all visible at once without scrolling, sized by how many there are (one big card, a pair,
 * a fan of three or four). With one or two the title and year sit under each card; with three or
 * four on a phone the covers speak for themselves (the title is the link's name), and from `sm`
 * up every card has its title. Your own profile gets one "+" card while a slot is free.
 */
export function FavoritesShowcase({
  entries,
  mine,
  onEdit,
  editAction,
}: {
  entries: readonly FavoriteEntry[];
  mine: boolean;
  onEdit: () => void;
  /** The header action ("Editar"), only on your own profile. */
  editAction?: React.ReactNode;
}) {
  const shown = entries.slice(0, FAVORITE_SLOTS);
  const adding = mine && shown.length < FAVORITE_SLOTS;
  const count = shown.length + (adding ? 1 : 0);
  if (!count) return null;
  const titled = count <= 2;
  return (
    <section aria-label="Jogos favoritos">
      <SectionHeader title="Favoritos" action={editAction} />
      <ul className={cn(row, cardWidth[count])}>
        {shown.map((entry, index) => (
          <li key={entry.game.id} className={card} style={fan(index, count)}>
            <Link
              href={gameHref(entry.game.id)}
              className={cn("block", coverRadius)}
              title={entry.game.title}
              aria-label={entry.game.title}
            >
              <Poster
                src={entry.game.image_url}
                title={entry.game.title}
                className={cn("w-full ring-1 ring-[rgb(255_255_255/0.1)] press:scale-[0.97]", coverDepth)}
              />
              <span
                className={cn(
                  "mt-2 block text-center sm:text-left",
                  !titled && "max-sm:sr-only",
                )}
              >
                <span className="line-clamp-2 text-footnote font-medium leading-tight text-label [overflow-wrap:anywhere] sm:text-subhead">
                  {entry.game.title}
                </span>
                {entry.game.release_year && (
                  <span className="tabular mt-0.5 block text-caption text-label-2 sm:text-footnote">
                    {entry.game.release_year}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
        {adding && (
          <li className={card} style={fan(count - 1, count)}>
            <button
              type="button"
              onClick={onEdit}
              aria-label="Escolher um favorito"
              className={cn(
                "grid aspect-[3/4] w-full place-items-center content-center gap-1.5 bg-[color-mix(in_srgb,var(--bg)_72%,transparent)] text-label-2 shadow-[inset_0_0_0_1.5px_var(--separator)] transition-colors hover:bg-fill-3 hover:text-label",
                coverRadius,
              )}
            >
              <Plus aria-hidden className="size-6" />
              <span className="text-footnote font-medium">{shown.length ? "Escolher" : "Escolher favoritos"}</span>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

/** The showcase's geometry while the favorites load: a hand of four. */
export function FavoritesShowcaseSkeleton() {
  return (
    <section aria-busy="true" aria-label="Carregando favoritos">
      <Skeleton className="h-8 w-28" />
      <div className={cn(row, cardWidth[4])}>
        {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => (
          <div key={index} className={card} style={fan(index, FAVORITE_SLOTS)}>
            <Skeleton className={cn("aspect-[3/4] w-full", coverRadius)} />
          </div>
        ))}
      </div>
    </section>
  );
}
