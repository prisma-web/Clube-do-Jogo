import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUiSignal } from '@/features/themes/scene-context';
import { controlTextStyle, decorInk, decorOutline, radii, themedStyles, useThemeColors, useThemeDecor, useThemeFinish } from '@/theme';
import type { VoteChoice } from '@clube-do-jogo/domain';
import { voteChoiceOptions } from './vote-choice-options';

export function PreferenceButtons({ value, counts, hideCounts = false, closed = false, tinted = false, disabled, onChange }: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  hideCounts?: boolean;
  closed?: boolean;
  tinted?: boolean;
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
        const color = active ? decor?.onInk ?? option.selected(colors) : tinted ? option.accent(colors) : colors.zinc400;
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
            style={({ pressed }) => [counts ? styles.target : styles.button, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
          >
            <View
              style={[
                styles.face,
                counts ? styles.compact : styles.large,
                active && [styles.active, { borderColor: decor?.ink ?? `${option.accent(colors)}8c` }],
                active && choiceHalo && { boxShadow: `0px 0px 10px ${option.accent(colors)}40` },
              ]}
            >
              <Ionicons name={option.icon} size={16} color={color} style={{ transform: [{ rotate: option.rotation }] }} />
              {!counts ? <Text style={[styles.label, { color }]} numberOfLines={1}>{option.label}</Text> : null}
              {counts && !hideCounts ? <Text style={[styles.count, { color }]}>{counts[option.value]}</Text> : null}
            </View>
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
  count: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, fontWeight: '600', ...controlTextStyle(button, 13) },
  active: { backgroundColor: colors.surfaceSoft, ...decorInk(decor) },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
}));
