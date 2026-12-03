import { Text, View } from 'react-native';
import { decorInk, decorInkText, radii, themedStyles } from '@/theme';

export function PlacementMedal({ value, size = 44, hidden = false }: { value: number; size?: number; hidden?: boolean }) {
  const styles = useStyles();
  return (
    <View
      style={[
        styles.medal,
        { width: size, height: size },
        value === 1 && styles.gold,
        value === 2 && styles.silver,
        value === 3 && styles.bronze,
        hidden && styles.hidden,
      ]}
      accessible
      accessibilityLabel={`${value}º lugar`}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.4) }, value <= 3 && styles.textOnMetal]}>{value}º</Text>
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  medal: {
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.zinc800,
    alignItems: 'center',
    justifyContent: 'center',
    ...(decor && { ...decorInk(decor, 'control'), borderWidth: 2, borderColor: decor.medalEdge }),
  },
  gold: { backgroundColor: colors.amber400, borderColor: colors.amber300, ...(decor && { backgroundColor: decor.medals[0], borderColor: decor.medalEdge }) },
  silver: { backgroundColor: colors.zinc300, borderColor: colors.zinc400, ...(decor && { backgroundColor: decor.medals[1], borderColor: decor.medalEdge }) },
  bronze: { backgroundColor: '#dc9d66', borderColor: '#dc9d66', ...(decor && { backgroundColor: decor.medals[2], borderColor: decor.medalEdge }) },
  text: { fontWeight: '900', color: colors.zinc300, ...decorInkText(decor) },
  textOnMetal: { color: colors.amber950, ...decorInkText(decor) },
  hidden: { opacity: 0 },
}));
