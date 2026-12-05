import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useUiSignal } from '@/features/themes/scene-context';
import { controlTextStyle, decorInk, decorOutline, radii, themedStyles, useThemeColors, useThemeDecor, useThemeFinish } from '@/theme';
import type { VoteChoice } from '@clube-do-jogo/domain';
import { voteChoiceOptions } from './vote-choice-options';

type Option = (typeof voteChoiceOptions)[number];

const leanSide: Record<VoteChoice, -1 | 0 | 1> = { would_not_play: -1, neutral: 0, would_play: 1 };

function LeanGlow({ option, lean, pressed }: { option: Option; lean: SharedValue<number>; pressed: boolean }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const accent = option.accent(colors);
  const side = leanSide[option.value];
  const glowStyle = useAnimatedStyle(() => ({
    opacity: pressed ? 1 : side === 0 ? 0 : interpolate(lean.get() * side, [0.15, 1], [0, 1], 'clamp'),
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.glow, { borderColor: accent, backgroundColor: `${accent}26` }, glowStyle]}>
      <Ionicons name={option.selectedIcon} size={17} color={accent} />
      <Text style={[styles.label, { color: accent }]} numberOfLines={1}>{option.label}</Text>
    </Animated.View>
  );
}

export function PreferenceButtons({ value, counts, hideCounts = false, closed = false, lean, disabled, onChange }: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  hideCounts?: boolean;
  closed?: boolean;
  lean?: SharedValue<number>;
  disabled?: boolean;
  onChange: (choice: VoteChoice) => void;
}) {
  const colors = useThemeColors();
  const decor = useThemeDecor();
  const { choiceHalo } = useThemeFinish();
  const styles = useStyles();
  const playSignal = useUiSignal();
  return (
    <View style={styles.row}>
      {voteChoiceOptions.map(option => {
        const active = value === option.value;
        const color = active ? decor?.onInk ?? option.selected(colors) : lean ? colors.zinc300 : colors.zinc400;
        const votes = counts && !hideCounts ? `: ${counts[option.value]} ${counts[option.value] === 1 ? 'voto' : 'votos'}` : '';
        return (
          <Pressable
            key={option.value}
            disabled={disabled}
            onPress={() => {
              playSignal('select');
              onChange(option.value);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${option.accessibilityName}${votes}${closed ? '. Ver quem votou' : ''}`}
            accessibilityState={{ selected: active, disabled }}
            style={({ pressed }) => [counts ? styles.target : styles.button, disabled && styles.disabled, pressed && !disabled && !lean && styles.pressed]}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.face,
                  counts ? styles.compact : styles.large,
                  active && [styles.active, { borderColor: decor?.ink ?? `${option.accent(colors)}8c` }],
                  active && choiceHalo && { boxShadow: `0px 0px 10px ${option.accent(colors)}40` },
                ]}
              >
                <Ionicons name={active ? option.selectedIcon : option.icon} size={counts ? 16 : 17} color={color} />
                {!counts ? <Text style={[styles.label, { color }]} numberOfLines={1}>{option.label}</Text> : null}
                {counts && !hideCounts ? <Text style={[styles.count, { color }]}>{counts[option.value]}</Text> : null}
                {lean && !counts ? <LeanGlow option={option} lean={lean} pressed={pressed && !disabled} /> : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor, button }) => ({
  row: { flexDirection: 'row', gap: 6 },
  target: { flex: 1, height: 44, justifyContent: 'center' },
  button: { flex: 1 },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    ...decorOutline(decor),
  },
  compact: { flexDirection: 'row', gap: 6, height: 32 },
  large: { gap: 2, height: 52, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, ...decorOutline(decor) },
  glow: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radii.md, borderWidth: 1, margin: -1 },
  count: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, fontWeight: '600', ...controlTextStyle(button, 13) },
  active: { backgroundColor: colors.surfaceSoft, ...decorInk(decor) },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
}));
