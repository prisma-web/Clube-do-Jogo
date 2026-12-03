import { View, type StyleProp, type ViewStyle } from 'react-native';

export function Fade({ color, height, from = 0, to = 1, steps: requestedSteps, style }: {
  color: string;
  height: number;
  from?: number;
  to?: number;
  steps?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const steps = requestedSteps ?? Math.max(8, Math.min(72, Math.ceil(height / 2)));
  const band = height / steps;
  const target = (index: number) => {
    const t = (index + 1) / steps;
    return Math.max(0, Math.min(0.999, from + (to - from) * Math.min(1, t * t * 1.4)));
  };
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height }, style]}>
      {Array.from({ length: steps }, (_, index) => {
        const previous = index ? target(index - 1) : 0;
        const opacity = 1 - (1 - target(index)) / (1 - previous);
        return (
          <View
            key={index}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: index * band, backgroundColor: color, opacity }}
          />
        );
      })}
    </View>
  );
}
