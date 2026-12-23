"use client";

import { countGames, listLabels, listPath, type CommunityList } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { CoverRow } from "@/components/ui/cover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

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
