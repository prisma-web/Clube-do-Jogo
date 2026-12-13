import { View } from 'react-native';
import { NEUTRAL_SELECTED, secretVotingLabels, type VoteChoice } from '@clube-do-jogo/domain';
import { Icon, Press, Text } from '@/ui/base';
import { alpha, useTones, voteChoiceOption } from './tone';
import { useColor } from '@/theme';

export function RevealedVote({ value, onSeeVotes, className = '' }: { value: VoteChoice | null; onSeeVotes: () => void; className?: string }) {
  const tones = useTones();
  const option = value ? voteChoiceOption(value) : null;
  const label = useColor('label');
  const tonePaint = option ? tones[option.tone] : null;
  const solid = tonePaint && value === 'neutral';
  const paint = solid ? { ...tonePaint, text: label, soft: alpha(tonePaint.tone, NEUTRAL_SELECTED.fill) } : tonePaint;
  const border = solid ? { borderWidth: NEUTRAL_SELECTED.edgeWidth, borderColor: alpha(tonePaint.tone, NEUTRAL_SELECTED.edge) } : null;
  return (
    <View className={`min-w-0 flex-row items-center gap-2 ${className}`}>
      <View
        accessible
        accessibilityLabel={option ? `${secretVotingLabels.yourVote}: ${option.label}` : secretVotingLabels.noVote}
        className={`h-11 min-w-0 flex-1 flex-row items-center gap-2 rounded-button px-2.5 ${paint ? '' : 'bg-fill-4'}`}
        style={paint ? [{ backgroundColor: paint.soft }, border] : undefined}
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
