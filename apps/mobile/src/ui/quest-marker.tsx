import { useEffect, useRef } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { QUEST_HOP, unreadIncreased } from '@clube-do-jogo/domain';
import { easeOutSoft, spring } from '@/theme/motion';
import { Text } from './base';
import { useCalm } from './feedback';

export function QuestMarker({ count }: { count: number | null }) {
  const calm = useCalm();
  const seen = useRef(count);
  const lift = useSharedValue(0);
  useEffect(() => {
    const previous = seen.current;
    seen.current = count;
    if (calm || !unreadIncreased(previous, count)) return;
    lift.set(withSequence(withTiming(-QUEST_HOP.height, { duration: QUEST_HOP.upMs, easing: easeOutSoft }), withSpring(0, spring.bouncy)));
  }, [count, calm, lift]);
  const hop = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  if (!count) return null;
  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={hop} className="size-[18px] items-center justify-center rounded-full bg-sys-red-solid">
      <Text maxFontSizeMultiplier={1} className="text-caption2 font-bold text-white">
        !
      </Text>
    </Animated.View>
  );
}
