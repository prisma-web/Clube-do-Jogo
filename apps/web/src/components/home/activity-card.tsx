"use client";

import { ListOrdered } from "lucide-react";
import { activityGroupLabel, GAME_STATUS_LABELS, toggleId, type FriendActivityItem, linkPath } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { CoverStrip } from "@/components/diary/lists";
import { LogMarks, ReviewText } from "@/components/diary/parts";
import { GameLink } from "@/components/game/game-link";
import { usePersonWarmup } from "@/components/person-link";
import { GameRowBody } from "@/components/game/game-card";
import { Avatar } from "@/components/ui/avatar";
import { Disclosure } from "@/components/ui/disclosure";
import { Poster } from "@/components/ui/poster";
import { useUrlIdSet } from "@/hooks/use-url-state";
import { countGames, formatAgo, listPath } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

type ListItem = Extract<FriendActivityItem, { kind: "list" }>;
type LogItem = Extract<FriendActivityItem, { kind: "log" }>;

function Byline({ item, verb }: { item: FriendActivityItem; verb: string }) {
  const warm = usePersonWarmup();
  return (
    <p className="flex min-w-0 items-baseline gap-1.5 text-subhead text-label-2">
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <Link href={linkPath("perfil", item.user)} onPointerDown={() => warm(item.user)} className="font-semibold text-label">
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

const GROUP_COVERS = 4;

function RegistroGroup({ id, group }: { id: string; group: NonNullable<LogItem["group"]> }) {
  const rest = group.count - Math.min(GROUP_COVERS, group.items.length);
  const hidden = group.count - group.items.length;
  const [opened, setOpened] = useUrlIdSet("grupos");
  return (
    <Disclosure
      open={opened.has(id)}
      onOpenChange={() => setOpened(toggleId(opened, id))}
      triggerClassName="mt-1.5 rounded-control"
      contentClassName="pt-1"
      summary={
        <span className="grid max-w-64 grid-cols-5 gap-1.5">
          <span className="sr-only">Ver os jogos</span>
          {group.items.slice(0, GROUP_COVERS).map(({ game }) => (
            <Poster key={game.id} src={game.image_url} title={game.title} thumb className="w-full" />
          ))}
          {rest > 0 && (
            <span className="tabular grid aspect-[3/4] place-items-center rounded-[8px] bg-fill-3 text-subhead font-semibold text-label">+{rest}</span>
          )}
        </span>
      }
    >
      <ul className="-mx-1">
        {group.items.map(({ id, game, log }) => (
          <li key={id}>
            <GameLink game={game} className="flex min-h-[3.75rem] items-center gap-3 rounded-control px-1 transition-colors hover:bg-fill-4">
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
      {hidden > 0 && <p className="px-1 py-2 text-footnote text-label-2">e mais {countGames(hidden)}</p>}
    </Disclosure>
  );
}

export function ActivityCard({ item, viewerId }: { item: FriendActivityItem; viewerId: string | null }) {
  const warm = usePersonWarmup();
  const avatar = (
    <Link href={linkPath("perfil", item.user)} onPointerDown={() => warm(item.user)} aria-hidden tabIndex={-1} className="shrink-0">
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
  if (item.group)
    return (
      <li className="flex gap-3 px-4 py-3.5">
        {avatar}
        <div className="min-w-0 flex-1">
          <Byline item={item} verb={activityGroupLabel(item.group)} />
          <RegistroGroup id={item.id} group={item.group} />
        </div>
      </li>
    );
  const { log, game } = item;
  return (
    <li className="flex gap-3 px-4 py-3.5">
      {avatar}
      <div className="min-w-0 flex-1">
        <Byline item={item} verb={log.review ? "resenhou" : "registrou"} />
        <div className="mt-1.5 flex min-w-0 gap-3">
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
          <Poster src={game.image_url} title={game.title} gameId={game.id} hiddenLink thumb className="w-14 self-start" />
        </div>
        {log.review && <ReviewText text={log.review} masked={log.spoiler && item.user.id !== viewerId} clamp className="mt-2.5" />}
      </div>
    </li>
  );
}
