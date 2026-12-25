"use client";

import { ListOrdered } from "lucide-react";
import {
  activityVerb,
  countGames,
  feedLessLabel,
  feedMoreLabel,
  formatTime,
  GAME_STATUS_LABELS,
  linkPath,
  listPath,
  splitFeedGames,
  toggleId,
  type CommunityList,
  type CommunityLog,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { CoverStrip } from "@/components/diary/lists";
import { LogMarks, ReviewText } from "@/components/diary/parts";
import { GameLink } from "@/components/game/game-link";
import { GameRowBody } from "@/components/game/game-card";
import { usePersonWarmup } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { Disclosure } from "@/components/ui/disclosure";
import { Poster } from "@/components/ui/poster";
import { useUrlIdSet } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";

type Group = NonNullable<CommunityLog["group"]>;

function Header({ item }: { item: CommunityLog }) {
  const warm = usePersonWarmup();
  const verb = item.group ? `registrou ${countGames(item.group.count)}` : activityVerb(item.log);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Link href={linkPath("perfil", item.user)} onPointerDown={() => warm(item.user)} aria-hidden tabIndex={-1} className="shrink-0">
        <Avatar src={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} className="size-6 text-[10px]" />
      </Link>
      <p className="min-w-0 flex-1 text-subhead text-label-2 [overflow-wrap:anywhere]">
        <Link href={linkPath("perfil", item.user)} onPointerDown={() => warm(item.user)} className="font-semibold text-label">
          {item.user.name}
        </Link>{" "}
        {verb}
      </p>
      <time dateTime={item.created_at} className="tabular shrink-0 text-footnote text-label-2">
        {formatTime(item.created_at)}
      </time>
    </div>
  );
}

export function ListPreview({ list, owner, className }: { list: CommunityList["list"]; owner?: string | null; className?: string }) {
  return (
    <div className={cn("relative p-3 transition-colors", className)}>
      <CoverStrip covers={list.covers.map((cover) => ({ id: cover.game_id, title: cover.title, image_url: cover.image_url }))} className="max-w-64" />
      <Link href={listPath(list)} className="mt-2.5 block after:absolute after:inset-0 after:rounded-[inherit]">
        <span className="block truncate text-headline text-label">{list.title}</span>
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
    </div>
  );
}

function GameRows({ items }: { items: Group["items"] }) {
  return (
    <ul className="-mx-1">
      {items.map(({ id, game, log }) => (
        <li key={id}>
          <GameLink game={game} className="flex min-h-[3.5rem] items-center gap-3 rounded-control px-1 transition-colors hover:bg-fill-4">
            <GameRowBody
              game={game}
              hideYear
              meta={
                <>
                  <LogMarks log={log} />
                  {log.status_after && <span className="truncate">{GAME_STATUS_LABELS[log.status_after]}</span>}
                </>
              }
            />
          </GameLink>
        </li>
      ))}
    </ul>
  );
}

function RegistroGroup({ id, group }: { id: string; group: Group }) {
  const { visible, rest } = splitFeedGames(group.items);
  const unloaded = group.count - group.items.length;
  const [opened, setOpened] = useUrlIdSet("grupos");
  const open = opened.has(id);
  return (
    <div className="mt-2">
      <GameRows items={visible} />
      {rest.length > 0 && (
        <Disclosure
          open={open}
          onOpenChange={() => setOpened(toggleId(opened, id))}
          className="mt-1"
          triggerClassName="min-h-10 justify-center rounded-control bg-fill-4 px-3 text-subhead font-semibold text-label transition-colors hover:bg-fill-3"
          summary={<span className="block text-center">{open ? feedLessLabel : feedMoreLabel(rest.length)}</span>}
          contentClassName="pt-1"
        >
          <GameRows items={rest} />
        </Disclosure>
      )}
      {unloaded > 0 && <p className="px-1 pt-2 text-footnote text-label-2">e mais {countGames(unloaded)}</p>}
    </div>
  );
}

export function ActivityCard({ item, viewerId }: { item: CommunityLog; viewerId: string | null }) {
  const { log, game } = item;
  return (
    <li className="card px-3.5 py-3">
      <Header item={item} />
      {item.group ? (
        <RegistroGroup id={item.id} group={item.group} />
      ) : (
        <>
          <div className="mt-2.5 flex min-w-0 items-start gap-3">
            <Poster src={game.image_url} title={game.title} gameId={game.id} hiddenLink thumb className="w-12" />
            <div className="min-w-0 flex-1">
              <GameLink game={game} className="block text-headline text-label [overflow-wrap:anywhere]">
                {game.title}
                {game.release_year ? <span className="tabular ml-1.5 text-footnote font-normal text-label-2">{game.release_year}</span> : null}
              </GameLink>
              <span className="mt-1 flex min-h-[1.125rem] flex-wrap items-center gap-x-2 gap-y-0.5">
                <LogMarks log={{ ...log, review: null }} />
                {log.status_after && <span className="text-footnote text-label-2">{GAME_STATUS_LABELS[log.status_after]}</span>}
                {log.platform && <span className="truncate text-footnote text-label-2">{log.platform}</span>}
              </span>
            </div>
          </div>
          {log.review && <ReviewText text={log.review} masked={log.spoiler && item.user.id !== viewerId} clamp className="mt-2.5" />}
        </>
      )}
    </li>
  );
}
