import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUiSignal } from '@/features/themes/scene-context';
import { controlTextStyle, decorInk, decorInkText, decorSquare, radii, spacing, themedStyles, useThemeColors, useThemeDecor, pressedStyle } from '@/theme';

export function Chip({ label, icon, selected, large, onPress }: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  selected?: boolean;
  large?: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const decor = useThemeDecor();
  const styles = useStyles();
  const playSignal = useUiSignal();
  return (
    <Pressable
      onPress={() => {
        playSignal('select');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 5, bottom: 5 }}
      accessibilityState={{ selected: Boolean(selected) }}
      style={pressedStyle(styles.chip, large && styles.large, selected && styles.chipSelected)}
    >
      {icon ? <Ionicons name={icon} size={13} color={selected ? decor?.onInk ?? colors.violet300 : colors.zinc400} /> : null}
      <Text style={[styles.label, large && styles.largeLabel, selected && styles.labelSelected]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = themedStyles((colors, { decor, button }) => ({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    ...decorSquare(decor),
  },
  large: { height: 40 },
  largeLabel: { fontSize: 13 },
  chipSelected: { borderColor: colors.violet400, backgroundColor: colors.selected, ...decorInk(decor) },
  label: { fontSize: 11, fontWeight: '700', color: colors.zinc400, ...controlTextStyle(button, 11) },
  labelSelected: { color: colors.violet300, ...decorInkText(decor) },
}));
