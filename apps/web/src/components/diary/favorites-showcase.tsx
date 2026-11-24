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
const grid = "grid grid-cols-4 gap-2.5 sm:gap-4";

/**
 * The four profile favorites as the profile's showcase: large covers lifted off the page with the
 * title and year under each, over a soft glow made from the covers themselves (blurred, faded at the
 * edges, so it reads in light and dark themes alike and bleeds to the screen edges on phones).
 * Your own empty slots open the editor; someone else's stay as quiet placeholders.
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
  // One glow column per slot, so an empty slot stays clear.
  const covers = Array.from({ length: FAVORITE_SLOTS }, (_, index) => entries[index]?.game.image_url?.trim() || null);
  return (
    <section aria-label="Jogos favoritos">
      <SectionHeader title="Favoritos" action={editAction} />
      <div className="relative isolate mt-3">
        {covers.some(Boolean) && (
          // The glow stays behind the covers and fades out before the titles, so they keep their
          // contrast on the light themes too.
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-x-4 -top-10 bottom-14 -z-10 flex overflow-hidden opacity-70 [mask-image:linear-gradient(to_bottom,transparent,#000_30%,#000_62%,transparent)] sm:-inset-x-8 sm:[mask-composite:intersect] sm:[mask-image:linear-gradient(to_bottom,transparent,#000_30%,#000_62%,transparent),linear-gradient(to_right,transparent,#000_15%,#000_85%,transparent)]"
          >
            {covers.map((url, index) =>
              url ? (
                <img
                  key={index}
                  src={url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-full min-w-0 flex-1 scale-125 object-cover blur-[40px] saturate-[1.8]"
                />
              ) : (
                <span key={index} className="flex-1" />
              ),
            )}
          </div>
        )}
        <ul className={grid}>
          {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => {
            const entry = entries[index];
            return (
              <li key={entry?.game.id || `slot-${index}`} className="min-w-0">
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
                    <span className="mt-2 line-clamp-2 text-caption font-medium leading-tight text-label [overflow-wrap:anywhere] sm:text-footnote">
                      {entry.game.title}
                    </span>
                    {entry.game.release_year && (
                      <span className="tabular mt-0.5 block text-caption2 text-label-2 sm:text-caption">
                        {entry.game.release_year}
                      </span>
                    )}
                  </Link>
                ) : mine ? (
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
                ) : (
                  <span aria-hidden className={cn("block aspect-[3/4] w-full bg-fill-4", coverRadius)} />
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
      <div className={cn(grid, "mt-3")}>
        {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => (
          <div key={index}>
            <Skeleton className={cn("aspect-[3/4] w-full", coverRadius)} />
            <Skeleton className="mt-2 h-3.5 w-4/5" />
          </div>
        ))}
      </div>
    </section>
  );
}
