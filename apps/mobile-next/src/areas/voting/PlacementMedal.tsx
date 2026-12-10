import { View } from 'react-native';
import { Text } from '@/ui/base';
import { useColors } from '@/theme';
import { useThemeSurfaces } from './tone';

export function PlacementMedal({ value, size = 'md' }: { value: number; size?: 'sm' | 'md' }) {
  const surfaces = useThemeSurfaces();
  const [ink1, ink2, ink3, rest, restInk] = useColors(['medal-1-ink', 'medal-2-ink', 'medal-3-ink', 'medal-rest', 'medal-rest-ink'] as const);
  const podium = value >= 1 && value <= 3;
  const fill = podium ? surfaces[`medal-${value}` as 'medal-1'] : undefined;
  const ink = podium ? [ink1, ink2, ink3][value - 1] : restInk;
  const radius = parseFloat(surfaces['medal-radius']) || 999;
  const box = size === 'md' ? { height: 44, minWidth: 44, paddingHorizontal: 8 } : { height: 32, minWidth: 32, paddingHorizontal: 4 };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${value}º lugar`}
      className="shrink-0 items-center justify-center"
      style={{
        ...box,
        borderRadius: radius,
        backgroundColor: podium ? undefined : rest,
        experimental_backgroundImage: fill,
        boxShadow: podium ? surfaces['medal-shadow'] : undefined,
      }}
    >
      <Text display className={`font-bold tabular ${size === 'md' ? 'text-title3' : 'text-footnote'}`} color={ink}>
        {value}º
      </Text>
    </View>
  );
}
