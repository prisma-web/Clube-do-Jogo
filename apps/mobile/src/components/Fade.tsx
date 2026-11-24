import { View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * A vertical fade into `color`, drawn as thin bands (the app has no gradient module, and adding a native
 * one would need a new build). `from` and `to` are the opacities at the top and the bottom.
 */
export function Fade({ color, height, from = 0, to = 1, steps = 14, style }: {
  color: string;
  height: number;
  from?: number;
  to?: number;
  steps?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const band = height / steps;
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height }, style]}>
      {Array.from({ length: steps }, (_, index) => {
        const t = (index + 0.5) / steps;
        // Ease in: the fade gathers near the bottom, like a CSS gradient with a soft start;
        // the last fifth is fully covered, so the band ends seamlessly in the colour.
        const opacity = from + (to - from) * Math.min(1, t * t * 1.4);
        return <View key={index} style={{ position: 'absolute', left: 0, right: 0, top: index * band, height: band + 0.5, backgroundColor: color, opacity }} />;
      })}
    </View>
  );
}
