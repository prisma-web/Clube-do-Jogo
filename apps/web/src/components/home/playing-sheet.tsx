"use client";

import { ChevronRight } from "lucide-react";
import { linkPath, playingOpenGameLabel, playingPeopleLabel, sinceLabel, type PlayingGroup } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { gameHref } from "@/lib/sections";

export default function PlayingSheet({ group, open, onOpenChange }: { group: PlayingGroup; open: boolean; onOpenChange: (open: boolean) => void }) {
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
