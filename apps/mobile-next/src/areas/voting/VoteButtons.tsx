import { View } from 'react-native';
import { secretVotingLabels, type VoteChoice } from '@clube-do-jogo/domain';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { useThemeSurfaces, useTones, VOTE_CHOICE_OPTIONS, voteChoiceOption } from './tone';

export function VoteButtons({ value, counts, hideCounts = false, closed = false, wouldPlayBlocked = false, onChange, className = '' }: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  hideCounts?: boolean;
  closed?: boolean;
  wouldPlayBlocked?: boolean;
  onChange: (choice: VoteChoice) => void;
  className?: string;
}) {
  const tones = useTones();
  const surfaces = useThemeSurfaces();
  const edge = parseFloat(surfaces['choice-on-edge']) || 0;
  return (
    <View className={`flex-row gap-2 ${className}`}>
      {VOTE_CHOICE_OPTIONS.map((option) => {
        const active = value === option.value;
        const blocked = option.value === 'would_play' && wouldPlayBlocked && !active;
        const count = hideCounts ? undefined : counts?.[option.value];
        const paint = tones[option.tone];
        const label = [count === undefined ? option.label : `${option.label}: ${count} ${count === 1 ? 'voto' : 'votos'}`, closed && 'Ver quem votou'].filter(Boolean).join('. ');
        return (
          <Press
            key={option.value}
            label={label}
            disabled={blocked}
            accessibilityState={{ selected: closed ? undefined : active, disabled: blocked }}
            onPress={() => {
              haptic.tick();
              onChange(option.value);
            }}
            className={`h-9 min-w-0 flex-1 flex-row items-center justify-center gap-1.5 rounded-button px-1 ${active ? '' : 'bg-fill-4'}`}
            style={active ? { backgroundColor: paint.soft, boxShadow: edge ? `inset 0 0 0 ${edge}px ${paint.edge}` : undefined } : undefined}
          >
            <View style={{ opacity: blocked ? 0.7 : 1 }}>
              <Icon name={option.icon} size={16} color={active ? paint.text : 'label-2'} />
            </View>
            <Text
              numberOfLines={1}
              className={`${count === undefined ? 'text-footnote' : 'text-subhead tabular'} ${active ? 'font-semibold' : 'text-label-2'}`}
              color={active ? paint.text : undefined}
              style={{ opacity: blocked ? 0.7 : 1 }}
            >
              {count ?? option.label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

export function RevealedVote({ value, onSeeVotes, className = '' }: { value: VoteChoice | null; onSeeVotes: () => void; className?: string }) {
  const tones = useTones();
  const option = value ? voteChoiceOption(value) : null;
  const paint = option ? tones[option.tone] : null;
  return (
    <View className={`min-w-0 flex-row items-center gap-2 ${className}`}>
      <View
        accessible
        accessibilityLabel={option ? `${secretVotingLabels.yourVote}: ${option.label}` : secretVotingLabels.noVote}
        className={`h-11 min-w-0 flex-1 flex-row items-center gap-2 rounded-button px-2.5 ${paint ? '' : 'bg-fill-4'}`}
        style={paint ? { backgroundColor: paint.soft } : undefined}
      >
        {option && paint ? <Icon name={option.icon} size={16} color={paint.text} /> : null}
        <View className="min-w-0">
          <Text numberOfLines={1} className="text-caption" color={paint?.text} style={{ opacity: 0.8 }}>
            {option ? secretVotingLabels.yourVote : secretVotingLabels.noVote}
          </Text>
          {option ? (
            <Text numberOfLines={1} className="text-footnote font-semibold" color={paint?.text}>
              {option.label}
            </Text>
          ) : null}
        </View>
      </View>
      <Press label={secretVotingLabels.seeVotes} onPress={onSeeVotes} className="h-11 shrink-0 flex-row items-center gap-1.5 rounded-button bg-fill-3 px-3">
        <Icon name="users" size={16} />
        <Text className="text-footnote font-semibold">{secretVotingLabels.seeVotes}</Text>
      </Press>
    </View>
  );
}
