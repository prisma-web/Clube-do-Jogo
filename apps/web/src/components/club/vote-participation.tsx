"use client";

import { useState } from "react";
import Link from "@/components/app-link";
import { ChevronDown, Users } from "lucide-react";
import {
  everyMemberCollapsed,
  everyoneVoted,
  participationSections,
  pendingVotesLabel,
  toggleAllMembersCollapsed,
  toggleMemberCollapsed,
  votingProgressLabels,
  type ParticipationGame,
  type ParticipationMember,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { cn } from "@/lib/utils";

function MemberName({ member, note }: { member: ParticipationMember; note: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} className="size-9" />
      <span className="min-w-0 flex-1 truncate text-body text-label">{member.name}</span>
      <span className="shrink-0 text-footnote text-label-2">{note}</span>
    </div>
  );
}

function PendingMember({
  member,
  games,
  collapsed,
  onToggle,
  onOpenGame,
}: {
  member: ParticipationMember;
  games: readonly ParticipationGame[];
  collapsed: boolean;
  onToggle: () => void;
  onOpenGame: () => void;
}) {
  const listId = `participation-${member.id}`;
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-controls={listId}
        className="flex w-full items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-fill-4 focus-visible:bg-fill-4 focus-visible:outline-none"
      >
        <span className="min-w-0 flex-1">
          <MemberName member={member} note={pendingVotesLabel(games.length)} />
        </span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-label-3 transition-transform", collapsed && "-rotate-90")} />
      </button>
      {!collapsed && (
        <ul id={listId} className="flex flex-wrap gap-1.5 pb-3 pl-16 pr-4">
          {games.map((game) => (
            <li key={game.id} className="w-10">
              <Link href={`/jogos/${game.id}`} onClick={onOpenGame} title={game.title} aria-label={game.title} className="block rounded-[0.375rem] focus-visible:outline-2 focus-visible:outline-accent">
                <Poster thumb src={game.image_url} title={game.title} className="w-full" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Participation({ voteMonth, onOpenGame }: { voteMonth: string; onOpenGame: () => void }) {
  const { dataClient, user, isDemo } = useApp();
  const query = useStaleQuery(
    `vote-participation:${voteMonth}:${user?.id}`,
    () => dataClient.readVoteParticipation(isDemo),
    Boolean(user),
    { staleTime: 0 },
  );
  const data = query.data;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  if (!data)
    return query.status === "error" ? (
      <EmptyState
        compact
        icon={<Users />}
        title="Não foi possível carregar quem falta votar"
        action={
          <Button variant="tinted" onClick={() => void query.refresh()}>
            Tentar novamente
          </Button>
        }
      />
    ) : (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-card" />
        ))}
      </div>
    );
  const { pending, done } = participationSections(data);
  const allCollapsed = everyMemberCollapsed(pending, collapsed);
  return (
    <div className="space-y-4">
      {everyoneVoted(data) && <Notice tone="success" title={votingProgressLabels.everyoneVoted} />}
      {pending.length > 1 && (
        <div className="-mt-1 flex justify-end">
          <Button size="sm" variant="plain" onClick={() => setCollapsed((current) => toggleAllMembersCollapsed(pending, current))}>
            {allCollapsed ? votingProgressLabels.expandAll : votingProgressLabels.collapseAll}
          </Button>
        </div>
      )}
      {pending.length > 0 && (
        <ul className="card divide-y divide-separator overflow-hidden">
          {pending.map(({ member, games }) => (
            <PendingMember
              key={member.id}
              member={member}
              games={games}
              collapsed={collapsed.has(member.id)}
              onToggle={() => setCollapsed((current) => toggleMemberCollapsed(current, member.id))}
              onOpenGame={onOpenGame}
            />
          ))}
        </ul>
      )}
      {done.length > 0 && data.games.length > 0 && (
        <ul className="card divide-y divide-separator overflow-hidden">
          {done.map((member) => (
            <li key={member.id} className="px-4 py-2">
              <MemberName member={member} note={votingProgressLabels.memberDone} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function VoteParticipationSheet({
  open,
  onOpenChange,
  voteMonth,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voteMonth: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={votingProgressLabels.participation}>
      <p className="mb-3 text-footnote text-label-2">{votingProgressLabels.participationDescription}</p>
      {open && <Participation voteMonth={voteMonth} onOpenGame={() => onOpenChange(false)} />}
    </Sheet>
  );
}
