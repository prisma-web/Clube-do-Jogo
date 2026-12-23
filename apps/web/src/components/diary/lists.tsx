"use client";

import { ListOrdered } from "lucide-react";
import Link from "@/components/app-link";
import { CoverRow } from "@/components/ui/cover-card";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { useListsOf } from "@clube-do-jogo/client";
import type { DiaryGame, ListSummary } from "@clube-do-jogo/data";
import { countGames, listLabels, listPath } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";
import { VisibilityTag } from "./parts";
import { useProfileAudience } from "./profile-audience";

export function useLists(ownerId: string | null) {
  return useListsOf(ownerId, useProfileAudience());
}

export function CoverStrip({ covers, className }: { covers: readonly DiaryGame[]; className?: string }) {
  return (
    <span aria-hidden className={cn("pointer-events-none flex", className)}>
      {Array.from({ length: 5 }).map((_, index) => {
        const game = covers[index];
        return (
          <span
            key={game?.id || index}
            style={{ zIndex: 5 - index }}
            className={cn("relative block w-[22%] shrink-0 rounded-[8px] ring-2 ring-[var(--bg-2)]", index > 0 && "-ml-[2.5%]")}
          >
            {game ? (
              <Poster src={game.image_url} title={game.title} thumb sizes="80px" className="w-full" />
            ) : (
              <span className="block aspect-[3/4] w-full rounded-[8px] bg-bg-3 shadow-[inset_0_0_0_0.5px_var(--separator)]" />
            )}
          </span>
        );
      })}
    </span>
  );
}

export function ListCard({ list, owner }: { list: ListSummary; owner?: string | null }) {
  return (
    <li className="min-w-0">
      <div className="card relative p-3 transition-[box-shadow,transform] duration-150 hover:shadow-[var(--glass-shadow)] press:scale-[0.99] bare-card min-[900px]:p-0">
        <CoverStrip covers={list.covers} className="min-[900px]:hidden" />
        <div className="max-[899px]:hidden">
          <CoverRow covers={list.covers} />
        </div>
        <Link href={listPath(list.id)} className="mt-3 block after:absolute after:inset-0 after:rounded-[inherit]">
          <span className="block truncate text-headline text-label">{list.title}</span>
          <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-footnote text-label-2">
            {owner && <span className="truncate">{owner}</span>}
            <span className="tabular">{countGames(list.item_count)}</span>
            {list.ranked && (
              <span className="inline-flex items-center gap-1">
                <ListOrdered aria-hidden className="size-3.5" />
                {listLabels.rankedTag}
              </span>
            )}
            <VisibilityTag visibility={list.visibility} className={list.visibility === "public" ? "min-[900px]:hidden" : undefined} />
          </span>
        </Link>
      </div>
    </li>
  );
}

export function ListCardSkeleton() {
  return (
    <li aria-hidden className="card bare-card p-3 min-[900px]:p-0">
      <Skeleton className="aspect-[8/3] w-full max-[899px]:hidden" />
      <span className="flex min-[900px]:hidden">
        {[0, 1, 2, 3, 4].map((index) => (
          <Skeleton key={index} className={cn("aspect-[3/4] w-[22%] rounded-[8px]", index > 0 && "-ml-[2.5%]")} />
        ))}
      </span>
      <Skeleton className="mt-3 h-[1.375rem] w-3/5" />
      <Skeleton className="mt-1 h-4 w-2/5" />
    </li>
  );
}

export function ListGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-3 sm:grid-cols-2 min-[900px]:grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]! min-[900px]:gap-x-6 min-[900px]:gap-y-8">{children}</ul>;
}
