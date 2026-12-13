import { createElement } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { NEUTRAL_SELECTED, voteChoiceAriaLabel, voteChoiceLabels, voteLimitReachedHint, type VoteChoice } from '@clube-do-jogo/domain';
import { hexMix, useColors, useDark, useThemeId, type ThemeId } from '@/theme';
import { feedback, Press, Text, type IconName } from './base';
import { iconNamed } from './icons.gen';
import { RollingNumber } from './rolling-number';

const options = [
  { value: 'would_not_play', tone: 'sys-red', icon: 'circle-x' },
  { value: 'neutral', tone: 'sys-gray', icon: 'circle-minus' },
  { value: 'would_play', tone: 'sys-green', icon: 'circle-check' },
] as const satisfies ReadonlyArray<{ value: VoteChoice; tone: string; icon: IconName }>;

interface ChoiceLook {
  rest: string;
  edge: number;
}

export const choiceLooks: Readonly<Record<ThemeId, ChoiceLook>> = {
  original: { rest: 'none', edge: 0 },
  deluxe: { rest: 'inset 0 0 0 1px rgba(211,181,99,0.16)', edge: 1 },
  'retro-tech': { rest: 'inset 0 0 0 1px rgba(75,65,61,0.34)', edge: 2 },
  'peaceful-island': { rest: '0 2px 0 rgba(142,112,66,0.16)', edge: 0 },
  'luminous-grove': { rest: 'inset 0 0 0 1px rgba(137,224,240,0.12)', edge: 1 },
  'cosmic-campfire': { rest: 'inset 0 0 0 1px rgba(228,188,136,0.12)', edge: 1 },
};

const withAlpha = (color: string, alpha: number) => `${color.slice(0, 7)}${Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0')}`;

export function VoteButtons({
  id,
  value,
  counts,
  hideCounts = false,
  closed = false,
  deck = false,
  wouldPlayBlocked = false,
  lean,
  onChange,
  className = '',
}: {
  id?: string;
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  hideCounts?: boolean;
  closed?: boolean;
  deck?: boolean;
  wouldPlayBlocked?: boolean;
  lean?: Partial<Record<VoteChoice, number>>;
  onChange: (choice: VoteChoice) => void;
  className?: string;
}) {
  const dark = useDark();
  const look = choiceLooks[useThemeId()];
  const { width } = useWindowDimensions();
  const [red, gray, green, label, label2, card, separator] = useColors(['sys-red', 'sys-gray', 'sys-green', 'label', 'label-2', 'surface-card', 'separator'] as const);
  const tones = { 'sys-red': red, 'sys-gray': gray, 'sys-green': green };
  const pick = (choice: VoteChoice) => {
    feedback('voteCast');
    onChange(choice);
  };
  if (deck)
    return (
      <View className={`flex-row items-start justify-center gap-7 ${className}`}>
        {options.map((option) => {
          const tone = tones[option.tone];
          const blocked = option.value === 'would_play' && wouldPlayBlocked;
          const lit = blocked ? 0 : (lean?.[option.value] ?? 0);
          const ink = hexMix(hexMix(tone, label, dark ? 0.7 : 0.26), label, lit);
          const ring = lit > 0 ? withAlpha(tone, 0.6 * lit) : separator;
          return (
            <Press key={option.value} label={voteChoiceLabels[option.value]} onPress={() => pick(option.value)} accessibilityState={{ disabled: blocked }} accessibilityHint={blocked ? voteLimitReachedHint : undefined} className={`w-16 items-center gap-1.5 ${blocked ? 'opacity-40' : ''}`}>
              <View
                collapsable={false}
                className="size-16 items-center justify-center rounded-full"
                style={{ backgroundColor: hexMix(tone, card, 0.2 * lit), boxShadow: `0 10px 24px -10px rgba(0,0,0,0.45), inset 0 0 0 1px ${ring}` }}
              >
                {createElement(iconNamed(option.icon), { size: 28, color: ink, strokeWidth: 1.75 })}
              </View>
              <Text className="text-footnote text-label-2">{voteChoiceLabels[option.value]}</Text>
            </Press>
          );
        })}
      </View>
    );
  return (
    <View className={`flex-row gap-2 ${className}`}>
      {options.map((option) => {
        const tone = tones[option.tone];
        const active = value === option.value;
        const blocked = option.value === 'would_play' && wouldPlayBlocked && !active;
        const count = hideCounts ? undefined : counts?.[option.value];
        const solid = active && option.value === 'neutral';
        const ink = solid ? label : active ? hexMix(tone, label, dark ? 0.7 : 0.26) : label2;
        const showIcon = !(hideCounts && width <= 420);
        const shadow = active ? (look.edge ? `inset 0 0 0 ${look.edge}px ${withAlpha(tone, 0.48)}` : 'none') : look.rest;
        return (
          <Press
            key={option.value}
            label={voteChoiceAriaLabel(option.value, count, closed)}
            disabled={blocked}
            accessibilityHint={blocked ? voteLimitReachedHint : undefined}
            accessibilityState={closed ? { disabled: blocked } : { selected: active, disabled: blocked }}
            onPress={() => pick(option.value)}
            className={`h-9 min-w-0 flex-1 flex-row items-center justify-center gap-1.5 rounded-button px-1 ${active ? '' : 'bg-fill-4'}`}
            style={solid ? { backgroundColor: withAlpha(tone, NEUTRAL_SELECTED.fill), borderWidth: NEUTRAL_SELECTED.edgeWidth, borderColor: withAlpha(tone, NEUTRAL_SELECTED.edge) } : active ? { backgroundColor: withAlpha(tone, 0.16), boxShadow: shadow } : { boxShadow: shadow }}
          >
            {showIcon ? <View className={blocked ? 'opacity-70' : ''}>{createElement(iconNamed(option.icon), { size: 16, color: ink, strokeWidth: solid ? 2.8 : 2, fill: active && !solid ? withAlpha(ink, 0.2) : 'none' })}</View> : null}
            {count === undefined ? (
              <Text numberOfLines={1} color={ink} className={`shrink text-footnote ${active ? 'font-semibold' : ''} ${blocked ? 'opacity-70' : ''}`}>
                {voteChoiceLabels[option.value]}
              </Text>
            ) : (
              <View className={blocked ? 'opacity-70' : ''}>
                <RollingNumber id={id && `${id}:${option.value}`} value={count} color={ink} className={`text-subhead ${active ? 'font-semibold' : ''}`} />
              </View>
            )}
          </Press>
        );
      })}
    </View>
  );
}
