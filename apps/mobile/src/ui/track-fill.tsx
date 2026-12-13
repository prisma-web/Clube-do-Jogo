import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

export function TrackFill({
  ratio,
  lead = 0,
  className = '',
  fillClassName = '',
}: {
  ratio: SharedValue<number> | DerivedValue<number>;
  lead?: number;
  className?: string;
  fillClassName?: string;
}) {
  const width = useSharedValue(0);
  const fill = useAnimatedStyle(() => {
    const w = width.get();
    const r = Math.min(1, Math.max(0, ratio.get()));
    return { opacity: w > 0 ? 1 : 0, transform: [{ translateX: lead + r * (w - 2 * lead) - w }] };
  });
  return (
    <View className={`overflow-hidden ${className}`} onLayout={(e) => width.set(e.nativeEvent.layout.width)}>
      <Animated.View className={`absolute inset-0 ${fillClassName}`} style={fill} />
    </View>
  );
}
