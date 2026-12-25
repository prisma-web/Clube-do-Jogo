import { useState } from 'react';
import { View } from 'react-native';
import { voteReasonLabel, type Game, type VoteChoice, type VoteParticipant, linkPath } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';
import { Segmented } from '@/ui/controls';
import { EmptyState } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { Sheet } from '@/ui/sheet';
import { VOTE_CHOICE_OPTIONS } from './tone';
import { bounded, CLUB_MEMBERS_MAX } from '@/ui/bounded';

function reasonLine(person: VoteParticipant) {
  if (person.reason === 'other' && person.reasonText) return person.reasonText;
  return voteReasonLabel(person.reason);
}

export interface ParticipantsTarget {
  game: Game;
  profiles: Record<VoteChoice, VoteParticipant[]>;
  choice: VoteChoice;
}

export function ParticipantsSheet({ target, onClose }: { target: ParticipantsTarget | null; onClose: () => void }) {
  return (
    <Sheet open={!!target} onClose={onClose} title="Escolhas do clube" size="half">
      {target ? <Participants key={`${target.game.id}:${target.choice}`} target={target} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Participants({ target, onClose }: { target: ParticipantsTarget; onClose: () => void }) {
  const [active, setActive] = useState<VoteChoice>(target.choice);
  const { game, profiles } = target;
  const people = profiles[active];
  return (
    <View className="gap-4 px-4 pb-6 pt-1">
      <View className="min-w-0 flex-row items-center gap-3">
        <Poster thumb src={game.image_url} title={game.title} width={48} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={2} className="text-headline">
            {game.title}
          </Text>
          {game.release_year ? <Text className="text-footnote tabular text-label-2">{game.release_year}</Text> : null}
        </View>
      </View>
      <Segmented label="Escolha" value={active} onChange={setActive} options={VOTE_CHOICE_OPTIONS.map(({ value, label }) => ({ value, label: `${label} · ${profiles[value].length}` }))} />
      {people.length ? (
        <ListSection>
          {bounded(people, CLUB_MEMBERS_MAX).map((person) => (
            <ListRow
              key={person.id}
              leading={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={40} />}
              title={person.name || 'Membro'}
              subtitle={active === 'would_not_play' ? reasonLine(person) : undefined}
              onPress={() => {
                onClose();
                go(linkPath('perfil', person));
              }}
            />
          ))}
        </ListSection>
      ) : (
        <EmptyState title="Ninguém escolheu esta opção" />
      )}
    </View>
  );
}
