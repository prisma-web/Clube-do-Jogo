"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  FEED_PLAYING_FACES,
  linkPath,
  playingNames,
  playingOpenGameLabel,
  playingPeopleLabel,
  sinceLabel,
  type PlayingGroup,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { gameHref } from "@/lib/sections";

function PlayingSheet({ group, open, onOpenChange }: { group: PlayingGroup; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { game, people } = group;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={game.title}
      description={playingPeopleLabel(people.length)}
      footer={
        <ButtonLink href={gameHref(game)} block onClick={() => onOpenChange(false)}>
          {playingOpenGameLabel}
        </ButtonLink>
      }
    >
      <ul className="divide-y divide-separator">
        {people.map(({ user, since }) => (
          <li key={user.id}>
            <Link href={linkPath("perfil", user)} onClick={() => onOpenChange(false)} className="flex min-h-[3.75rem] items-center gap-3">
              <Avatar src={user.avatar_url} crop={user.avatar_crop} name={user.name} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body text-label">{user.name}</span>
                <span className="block text-footnote text-label-2">{sinceLabel(since)}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-label-3" />
            </Link>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function PlayingItem({ group }: { group: PlayingGroup }) {
  const [open, setOpen] = useState(false);
  const { game, people } = group;
  const faces = people.map(({ user }) => ({ id: user.id, name: user.name, avatar_url: user.avatar_url, avatar_crop: user.avatar_crop }));
  const names = playingNames(people);
  return (
    <li className="w-[6.25rem] shrink-0 sm:w-36">
      <Poster src={game.image_url} title={game.title} gameId={game.id} className="w-full" />
      <button type="button" onClick={() => setOpen(true)} className="mt-2 block w-full min-w-0 rounded-control text-left" aria-label={`${game.title}: ${names}`}>
        <AvatarStack people={faces} max={FEED_PLAYING_FACES} size="size-[1.375rem]" ring="var(--bg)" className="-space-x-1.5" />
        <span className="mt-1 block truncate text-footnote text-label-2">{names}</span>
      </button>
      <PlayingSheet group={group} open={open} onOpenChange={setOpen} />
    </li>
  );
}

export function PlayingShelf({ label, groups }: { label: string; groups: readonly PlayingGroup[] }) {
  return (
    <HorizontalScroller label={label} className="-mx-4 sm:mx-0" scrollerClassName="px-4 pb-1 sm:px-0">
      <ul className="flex w-max gap-x-3 pt-1 sm:gap-x-4">
        {groups.map((group) => (
          <PlayingItem key={group.game.id} group={group} />
        ))}
      </ul>
    </HorizontalScroller>
  );
}
