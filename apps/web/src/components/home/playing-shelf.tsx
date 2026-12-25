"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { FEED_PLAYING_FACES, playingNames, type PlayingGroup } from "@clube-do-jogo/domain";
import { AvatarStack } from "@/components/ui/avatar";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Poster } from "@/components/ui/poster";

const PlayingSheet = dynamic(() => import("./playing-sheet"), { ssr: false });

function PlayingItem({ group }: { group: PlayingGroup }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const { game, people } = group;
  const faces = people.map(({ user }) => ({ id: user.id, name: user.name, avatar_url: user.avatar_url, avatar_crop: user.avatar_crop }));
  const names = playingNames(people);
  return (
    <li className="w-[6.25rem] shrink-0 sm:w-36">
      <Poster src={game.image_url} title={game.title} gameId={game.id} className="w-full" />
      <button type="button" onClick={() => {
          setOpened(true);
          setOpen(true);
        }} className="mt-2 block w-full min-w-0 rounded-control text-left" aria-label={`${game.title}: ${names}`}>
        <AvatarStack people={faces} max={FEED_PLAYING_FACES} size="size-[1.375rem]" ring="var(--bg)" className="-space-x-1.5" />
        <span className="mt-1 block truncate text-footnote text-label-2">{names}</span>
      </button>
      {opened && <PlayingSheet group={group} open={open} onOpenChange={setOpen} />}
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
