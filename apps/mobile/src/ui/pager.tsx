import type { NativeSyntheticEvent } from 'react-native';
import PagerView from 'react-native-pager-view';
import Animated, { useEvent, useSharedValue, type SharedValue } from 'react-native-reanimated';

export const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

interface PageScroll {
  position: number;
  offset: number;
}

export function usePagerPosition(initial: number) {
  const position: SharedValue<number> = useSharedValue(initial);
  const onPageScroll = useEvent<NativeSyntheticEvent<PageScroll>>(
    (event) => {
      'worklet';
      position.set(event.position + event.offset);
    },
    ['onPageScroll'],
  );
  return { position, onPageScroll };
}
