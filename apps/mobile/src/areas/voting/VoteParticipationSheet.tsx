import { useState } from 'react';
import { View } from 'react-native';
import { useVoteParticipation } from '@clube-do-jogo/client';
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
  gameHref,
} from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { Sheet } from '@/ui/sheet';
import { Notice } from '@/ui/form';
import { bounded, CLUB_MEMBERS_MAX } from '@/ui/bounded';

function MemberName({ member, note }: { member: ParticipationMember; note: string }) {
  return (
    <View className="min-w-0 flex-1 flex-row items-center gap-3">
      <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} size={36} />
      <Text numberOfLines={1} className="min-w-0 flex-1 text-body">
        {member.name}
      </Text>
      <Text className="shrink-0 text-footnote text-label-2">{note}</Text>
    </View>
  );
}

function PendingMember({ member, games, collapsed, onToggle, onOpenGame }: { member: ParticipationMember; games: readonly ParticipationGame[]; collapsed: boolean; onToggle: () => void; onOpenGame: (id: string) => void }) {
  return (
    <View>
      <Press feedback="row" onPress={onToggle} accessibilityState={{ expanded: !collapsed }} className="flex-row items-center gap-2 px-4 py-3">
        <MemberName member={member} note={pendingVotesLabel(games.length)} />
        <View style={{ transform: [{ rotate: collapsed ? '-90deg' : '0deg' }] }}>
          <Icon name="chevron-down" size={16} color="label-3" />
        </View>
      </Press>
      {!collapsed ? (
        <View className="flex-row flex-wrap gap-1.5 pb-3 pl-16 pr-4">
          {games.map((game) => (
            <Poster key={game.id} thumb src={game.image_url} title={game.title} width={40} onPress={() => onOpenGame(game.id)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Participation({ onOpenGame }: { onOpenGame: (id: string) => void }) {
  const query = useVoteParticipation();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const data = query.data;
  if (!data)
    return query.error ? (
      <EmptyState icon="users" title="Não foi possível carregar quem falta votar" action={<Button variant="tinted" title="Tentar novamente" onPress={() => void query.refetch()} />} />
    ) : (
      <View className="gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-card" />
        ))}
      </View>
    );
  const { pending, done } = participationSections(data);
  const allCollapsed = everyMemberCollapsed(pending, collapsed);
  return (
    <View className="gap-4">
      {everyoneVoted(data) ? <Notice tone="success" title={votingProgressLabels.everyoneVoted} /> : null}
      {pending.length > 1 ? (
        <View className="-mt-1 flex-row justify-end">
          <Button size="sm" variant="plain" title={allCollapsed ? votingProgressLabels.expandAll : votingProgressLabels.collapseAll} onPress={() => setCollapsed(toggleAllMembersCollapsed(pending, collapsed))} />
        </View>
      ) : null}
      {pending.length ? (
        <Card>
          {bounded(pending, CLUB_MEMBERS_MAX).map(({ member, games }, i) => (
            <View key={member.id} className={i ? 'border-t-hairline border-separator' : ''}>
              <PendingMember member={member} games={games} collapsed={collapsed.has(member.id)} onToggle={() => setCollapsed(toggleMemberCollapsed(collapsed, member.id))} onOpenGame={onOpenGame} />
            </View>
          ))}
        </Card>
      ) : null}
      {done.length && data.games.length ? (
        <Card>
          {bounded(done, CLUB_MEMBERS_MAX).map((member, i) => (
            <View key={member.id} className={`flex-row px-4 py-2 ${i ? 'border-t-hairline border-separator' : ''}`}>
              <MemberName member={member} note={votingProgressLabels.memberDone} />
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

export function VoteParticipationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={votingProgressLabels.participation} size="half">
      <View className="gap-3 px-4 pb-6">
        <Text className="text-footnote text-label-2">{votingProgressLabels.participationDescription}</Text>
        {open ? (
          <Participation
            onOpenGame={(id) => {
              onClose();
              go(gameHref({ id }));
            }}
          />
        ) : null}
      </View>
    </Sheet>
  );
}
