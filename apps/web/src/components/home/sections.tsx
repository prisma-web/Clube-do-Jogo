"use client";

import { ChevronRight } from "lucide-react";
import type { CommunityList, StaffPostCard } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { GameCollection, type GameEntry } from "@/components/game/game-card";
import { GameCover } from "@/components/game-cover";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ListPreview } from "./activity-card";

const bleed = "-mx-4 sm:mx-0";
const bleedContent = "px-4 pb-1 sm:px-0";
const cardWidth = "w-[min(17.5rem,78vw)] shrink-0";

export function HomeSection({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="font-display text-title3 text-label">
        {href ? (
          <Link href={href} className="inline-flex min-h-11 items-center gap-1 rounded-button">
            {title}
            <ChevronRight aria-hidden className="size-5 text-label-3" />
          </Link>
        ) : (
          <span className="flex min-h-11 items-center">{title}</span>
        )}
      </h2>
      {children}
    </section>
  );
}

export function GameShelf({ label, entries, showStatus, eagerCovers }: { label: string; entries: readonly GameEntry[]; showStatus?: boolean; eagerCovers?: number }) {
  return (
    <HorizontalScroller label={label} className={bleed} scrollerClassName={bleedContent}>
      <GameCollection
        view="grid"
        entries={entries}
        showStatus={showStatus}
        eagerCovers={eagerCovers}
        className="flex w-max gap-x-3 pt-1 sm:gap-x-4 [&>li]:w-[6.25rem] [&>li]:shrink-0 sm:[&>li]:w-36 [&>li>a>span:nth-child(2)]:pr-0 [&>li>span>button]:hidden"
      />
    </HorizontalScroller>
  );
}

export function ListShelf({ label, lists }: { label: string; lists: readonly CommunityList[] }) {
  return (
    <HorizontalScroller label={label} className={bleed} scrollerClassName={cn(bleedContent, "gap-3")}>
      {lists.map((item) => (
        <div key={item.id} className={cn("card overflow-hidden", cardWidth)}>
          <ListPreview list={item.list} owner={item.user.name} className="hover:bg-fill-4" />
        </div>
      ))}
    </HorizontalScroller>
  );
}

export function StaffPosts({ posts }: { posts: readonly StaffPostCard[] }) {
  const single = posts.length === 1;
  return (
    <HorizontalScroller label="Novidades da equipe" className={bleed} scrollerClassName={cn(bleedContent, "gap-3")}>
      {posts.map((post) => (
        <Link
          key={post.id}
          href={`/novidades/${post.id}`}
          className={cn("card block overflow-hidden transition-transform press:scale-[0.99]", single ? "w-full max-w-xl" : cardWidth)}
        >
          {post.cover_url && (
            <GameCover src={post.cover_url} alt="" sizes="(min-width: 640px) 576px, 100vw" className={cn("w-full object-cover", single ? "aspect-[2/1]" : "aspect-video")} />
          )}
          <span className="block px-4 py-3">
            <span className="line-clamp-2 text-headline text-label">{post.title}</span>
            {post.summary && <span className="mt-0.5 line-clamp-2 text-subhead text-label-2">{post.summary}</span>}
          </span>
        </Link>
      ))}
    </HorizontalScroller>
  );
}

export function SectionsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-6" aria-label="Carregando">
      {Array.from({ length: count }).map((_, section) => (
        <div key={section}>
          <div className="flex h-11 items-center">
            <Skeleton className="h-6 w-36" />
          </div>
          <div className="flex gap-3 overflow-hidden pb-1 pt-1 sm:gap-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="w-[6.25rem] shrink-0 sm:w-36">
                <Skeleton className="aspect-[264/374] w-full" />
                <Skeleton className="mt-2 h-4 w-4/5" />
                <Skeleton className="mt-1 h-3.5 w-1/3" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
