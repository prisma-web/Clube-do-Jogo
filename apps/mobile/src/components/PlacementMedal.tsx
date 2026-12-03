import { Text, View } from 'react-native';
import { themedStyles, useThemeFinish } from '@/theme';

export function PlacementMedal({ value, size = 40, hidden = false }: { value: number; size?: number; hidden?: boolean }) {
  const styles = useStyles();
  const { medals } = useThemeFinish();
  const face = medals.places[value - 1] ?? medals.rest;
  return (
    <View
      style={[
        styles.medal,
        medals.frame,
        { width: size, height: size, backgroundColor: face.color, experimental_backgroundImage: face.image },
        hidden && styles.hidden,
      ]}
      accessible
      accessibilityLabel={`${value}º lugar`}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.4), color: face.ink }]}>{value}º</Text>
    </View>
  );
}

const useStyles = themedStyles(() => ({
  medal: { alignItems: 'center', justifyContent: 'center', borderWidth: 0 },
  text: { fontWeight: '900' },
  hidden: { opacity: 0 },
}));
