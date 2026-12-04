"use client";

import { ListOrdered } from "lucide-react";
import { GAME_STATUS_LABELS, type FriendActivityItem } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { CoverStrip } from "@/components/diary/lists";
import { LogMarks, ReviewText, gameHref, profileHref } from "@/components/diary/parts";
import { Avatar } from "@/components/ui/avatar";
import { Poster } from "@/components/ui/poster";
import { countGames, formatAgo, listPath } from "@/lib/diary";
import { cn } from "@/lib/utils";

type ListItem = Extract<FriendActivityItem, { kind: "list" }>;

function Byline({ item, verb }: { item: FriendActivityItem; verb: string }) {
  return (
    <p className="flex min-w-0 items-baseline gap-1.5 text-subhead text-label-2">
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <Link href={profileHref(item.user.id)} className="font-semibold text-label">
          {item.user.name}
        </Link>{" "}
        {verb}
      </span>
      <time dateTime={item.created_at} className="tabular shrink-0 text-footnote text-label-2">
        {formatAgo(item.created_at)}
      </time>
    </p>
  );
}

export function ListPreview({ list, owner, className }: { list: ListItem["list"]; owner?: string | null; className?: string }) {
  return (
    <Link href={listPath(list.id)} className={cn("block p-3 transition-colors", className)}>
      <CoverStrip covers={list.covers.map((cover) => ({ id: cover.game_id, title: cover.title, image_url: cover.image_url }))} className="max-w-64" />
      <span className="mt-2.5 block truncate text-headline text-label">{list.title}</span>
      <span className="mt-0.5 flex min-w-0 items-center gap-2 text-footnote text-label-2">
        {owner && <span className="truncate">{owner}</span>}
        <span className="tabular shrink-0">{countGames(list.item_count)}</span>
        {list.ranked && (
          <span className="inline-flex shrink-0 items-center gap-1">
            <ListOrdered aria-hidden className="size-3.5" />
            Ranqueada
          </span>
        )}
      </span>
    </Link>
  );
}

export function ActivityCard({ item, viewerId }: { item: FriendActivityItem; viewerId: string | null }) {
  const avatar = (
    <Link href={profileHref(item.user.id)} aria-hidden tabIndex={-1} className="shrink-0">
      <Avatar src={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} className="size-10" />
    </Link>
  );
  if (item.kind === "list")
    return (
      <li className="flex gap-3 px-4 py-3.5">
        {avatar}
        <div className="min-w-0 flex-1">
          <Byline item={item} verb="criou uma lista" />
          <ListPreview list={item.list} className="mt-2 rounded-control bg-fill-4 hover:bg-fill-3" />
        </div>
      </li>
    );
  const { log, game } = item;
  return (
    <li className="flex gap-3 px-4 py-3.5">
      {avatar}
      <div className="min-w-0 flex-1">
        <Byline item={item} verb={log.replay ? "rejogou" : log.review ? "resenhou" : "registrou"} />
        <div className="mt-1.5 flex min-w-0 gap-3">
          <div className="min-w-0 flex-1">
            <Link href={gameHref(game.id)} className="block text-headline text-label [overflow-wrap:anywhere]">
              {game.title}
              {game.release_year ? <span className="tabular ml-1.5 text-footnote font-normal text-label-2">{game.release_year}</span> : null}
            </Link>
            <span className="mt-1 flex min-h-[1.125rem] flex-wrap items-center gap-x-2 gap-y-0.5">
              <LogMarks log={{ ...log, review: null }} />
              {log.status_after && <span className="text-footnote text-label-2">{GAME_STATUS_LABELS[log.status_after]}</span>}
              {log.platform && <span className="truncate text-footnote text-label-2">{log.platform}</span>}
            </span>
          </div>
          <Link href={gameHref(game.id)} aria-hidden tabIndex={-1} className="shrink-0 self-start">
            <Poster src={game.image_url} title={game.title} thumb className="w-14" />
          </Link>
        </div>
        {log.review && <ReviewText text={log.review} masked={log.spoiler && item.user.id !== viewerId} clamp className="mt-2.5" />}
      </div>
    </li>
  );
}
