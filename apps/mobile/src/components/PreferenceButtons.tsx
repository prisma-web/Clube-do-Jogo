import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUiSignal } from '@/features/themes/scene-context';
import { controlTextStyle, decorInk, decorOutline, radii, spacing, themedStyles, useThemeColors, useThemeDecor } from '@/theme';
import type { VoteChoice } from '@clube-do-jogo/domain';
import { voteChoiceOptions } from './vote-choice-options';

export function PreferenceButtons({ value, counts, closed = false, tinted = false, disabled, onChange }: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  closed?: boolean;
  tinted?: boolean;
  disabled?: boolean;
  onChange: (choice: VoteChoice) => void;
}) {
  const colors = useThemeColors();
  const decor = useThemeDecor();
  const styles = useStyles();
  const playSignal = useUiSignal();
  return (
    <View style={styles.row}>
      {voteChoiceOptions.map(option => {
        const active = value === option.value;
        const color = active ? decor?.onInk ?? option.selected(colors) : tinted ? option.accent(colors) : colors.zinc400;
        const votes = counts ? `: ${counts[option.value]} ${counts[option.value] === 1 ? 'voto' : 'votos'}` : '';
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
            style={({ pressed }) => [
              styles.button,
              active && [styles.active, { borderColor: decor?.ink ?? option.accent(colors) }],
              disabled && styles.disabled,
              pressed && !disabled && styles.pressed,
            ]}
          >
            <View style={styles.tally}>
              <Ionicons name={option.icon} size={16} color={color} />
              {counts ? <Text style={[styles.count, { color }]}>{counts[option.value]}</Text> : null}
            </View>
            <Text style={[styles.label, { color }]} numberOfLines={1}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor, button }) => ({
  row: { flexDirection: 'row', gap: spacing.sm },
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    height: 56,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    ...decorOutline(decor),
  },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 20 },
  count: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, fontWeight: '600', ...controlTextStyle(button, 13) },
  active: { backgroundColor: colors.surfaceSoft, ...decorInk(decor) },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
}));
