"use client";

import { Users } from "lucide-react";
import {
  everyoneVoted,
  pendingVotesLabel,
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

function MemberName({ member, note }: { member: ParticipationMember; note: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} className="size-9" />
      <span className="min-w-0 flex-1 truncate text-body text-label">{member.name}</span>
      <span className="shrink-0 text-footnote text-label-2">{note}</span>
    </div>
  );
}

function PendingMember({ member, games }: { member: ParticipationMember; games: ReadonlyMap<string, ParticipationGame> }) {
  return (
    <li className="space-y-2 px-4 py-3">
      <MemberName member={member} note={pendingVotesLabel(member.missingGameIds.length)} />
      <ul className="flex flex-wrap gap-1.5 pl-12">
        {member.missingGameIds.map((id) => {
          const game = games.get(id);
          return game ? (
            <li key={id} title={game.title} className="w-10">
              <Poster thumb src={game.image_url} title={game.title} className="w-full" />
            </li>
          ) : null;
        })}
      </ul>
    </li>
  );
}

function Participation({ voteMonth }: { voteMonth: string }) {
  const { dataClient, user, isDemo } = useApp();
  const query = useStaleQuery(
    `vote-participation:${voteMonth}:${user?.id}`,
    () => dataClient.readVoteParticipation(isDemo),
    Boolean(user),
    { staleTime: 0 },
  );
  const data = query.data;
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
  const games = new Map(data.games.map((game) => [game.id, game]));
  const pending = data.members
    .filter((member) => member.missingGameIds.length > 0)
    .sort((left, right) => right.missingGameIds.length - left.missingGameIds.length);
  const done = data.members.filter((member) => member.missingGameIds.length === 0);
  return (
    <div className="space-y-4">
      {everyoneVoted(data) && <Notice tone="success" title={votingProgressLabels.everyoneVoted} />}
      {pending.length > 0 && (
        <ul className="card divide-y divide-separator overflow-hidden">
          {pending.map((member) => (
            <PendingMember key={member.id} member={member} games={games} />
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
      {open && <Participation voteMonth={voteMonth} />}
    </Sheet>
  );
}
