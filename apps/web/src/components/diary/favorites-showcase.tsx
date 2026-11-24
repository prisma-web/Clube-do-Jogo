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
const coverDepth = "shadow-[0_14px_28px_-12px_rgb(0_0_0/0.55),0_2px_6px_rgb(0_0_0/0.18)]";
/** Phone: a shelf of big covers that scrolls sideways. From `sm` up: the four in one row. */
const shelf =
  "no-scrollbar -mx-4 -my-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-3 sm:mx-0 sm:my-0 sm:grid sm:grid-cols-4 sm:gap-5 sm:overflow-visible sm:p-0";
const slot = "w-[38vw] max-w-[10.5rem] shrink-0 snap-start min-w-0 sm:w-auto sm:max-w-none";

/**
 * The four profile favorites, the first thing under the name: big covers lifted off the page with
 * the title and year under each. Your own empty slots open the editor; someone else's profile shows
 * only the favorites they picked.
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
  const slots = mine ? FAVORITE_SLOTS : Math.min(FAVORITE_SLOTS, entries.length);
  return (
    <section aria-label="Jogos favoritos">
      <SectionHeader title="Favoritos" action={editAction} />
      <div className="mt-3">
        <ul className={shelf}>
          {Array.from({ length: slots }).map((_, index) => {
            const entry = entries[index];
            return (
              <li key={entry?.game.id || `slot-${index}`} className={slot}>
                {entry ? (
                  <Link
                    href={gameHref(entry.game.id)}
                    className={cn("group block", coverRadius)}
                    title={entry.game.title}
                  >
                    <Poster
                      src={entry.game.image_url}
                      title={entry.game.title}
                      className={cn(
                        "w-full ring-1 ring-[rgb(255_255_255/0.08)] transition-transform duration-200 group-hover:-translate-y-1 press:scale-[0.97]",
                        coverDepth,
                      )}
                    />
                    <span className="mt-2 line-clamp-2 text-footnote font-medium leading-tight text-label [overflow-wrap:anywhere] sm:text-subhead">
                      {entry.game.title}
                    </span>
                    {entry.game.release_year && (
                      <span className="tabular mt-0.5 block text-caption text-label-2 sm:text-footnote">
                        {entry.game.release_year}
                      </span>
                    )}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={onEdit}
                    aria-label="Escolher um favorito"
                    className={cn(
                      "grid aspect-[3/4] w-full place-items-center bg-fill-4 text-label-2 shadow-[inset_0_0_0_1.5px_var(--separator)] transition-colors hover:bg-fill-3 hover:text-label",
                      coverRadius,
                    )}
                  >
                    <Plus aria-hidden className="size-6" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The showcase's geometry while the favorites load. */
export function FavoritesShowcaseSkeleton() {
  return (
    <section aria-busy="true" aria-label="Carregando favoritos">
      <Skeleton className="h-8 w-28" />
      <div className={cn(shelf, "mt-3 overflow-hidden sm:mt-3")}>
        {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => (
          <div key={index} className={slot}>
            <Skeleton className={cn("aspect-[3/4] w-full", coverRadius)} />
            <Skeleton className="mt-2 h-3.5 w-4/5" />
          </div>
        ))}
      </div>
    </section>
  );
}
