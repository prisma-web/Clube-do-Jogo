import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Platform, RefreshControl, View, type NativeScrollEvent, type NativeSyntheticEvent, type RefreshControlProps } from 'react-native';
import { GestureDetector, GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { PULL_MARK, pullDotLight, pullProgress } from '@clube-do-jogo/domain';
import { spring, timing } from '@/theme/motion';
import { haptic } from './haptics';
import { BrandMark } from './brand-mark';
import { useCalm } from './feedback';

const UNFIRED_MS = 700;
const CLAIMS_PULL = Platform.OS === 'android';

export interface Refresh {
  control: ReactElement<RefreshControlProps> | undefined;
  refreshing: boolean;
  start: () => void;
}

export function useRefresh(onRefresh?: () => Promise<unknown>): Refresh | undefined {
  const [refreshing, setRefreshing] = useState(false);
  if (!onRefresh) return undefined;
  const start = () => {
    if (refreshing) return;
    setRefreshing(true);
    void onRefresh().finally(() => setRefreshing(false));
  };
  return {
    refreshing,
    start,
    control: CLAIMS_PULL ? undefined : <RefreshControl refreshing={refreshing} tintColor="transparent" onRefresh={start} />,
  };
}

export function useRestingOffset() {
  const offset = useSharedValue(0);
  const rest = (event: NativeSyntheticEvent<NativeScrollEvent>) => offset.set(event.nativeEvent.contentOffset.y);
  return { offset, onScrollEndDrag: rest, onMomentumScrollEnd: rest };
}

function useDotStyle(pull: SharedValue<number>, press: SharedValue<number>, index: number) {
  return useAnimatedStyle(() => ({
    opacity: PULL_MARK.idleDot + (1 - PULL_MARK.idleDot) * pullDotLight(pull.get(), index),
    transform: [{ scale: press.get() }],
  }));
}

export function PullMark({ refresh, offset, top = 0, children }: { refresh: Refresh; offset: SharedValue<number>; top?: number; children: ReactNode }) {
  const { refreshing, start } = refresh;
  const calm = useCalm();
  const pull = useSharedValue(0);
  const press = useSharedValue(1);
  const busy = useSharedValue(false);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const tracking = useSharedValue(false);
  const claimed = useSharedValue(false);

  useEffect(() => {
    if (refreshing) {
      busy.set(true);
      haptic.light();
      pull.set(1);
      if (!calm) press.set(withSequence(withTiming(PULL_MARK.pressScale, { duration: PULL_MARK.pressMs }), withSpring(1, spring.bouncy)));
    } else if (busy.get()) {
      busy.set(false);
      pull.set(withDelay(PULL_MARK.pressMs * 3, withTiming(0, timing.fade)));
    }
  }, [refreshing, calm, busy, press, pull]);

  const release = () => {
    'worklet';
    if (!tracking.get()) return;
    tracking.set(false);
    const fired = claimed.get() && pull.get() >= 1;
    claimed.set(false);
    if (busy.get() || pull.get() === 0) return;
    if (fired) scheduleOnRN(start);
    pull.set(pull.get() >= 1 ? withDelay(UNFIRED_MS, withTiming(0, timing.fade)) : withTiming(0, timing.fade));
  };

  const watch = usePanGesture({
    manualActivation: true,
    onTouchesDown: (event) => {
      if (event.numberOfTouches > 1) return;
      const touch = event.allTouches[0];
      tracking.set(!busy.get());
      claimed.set(false);
      startX.set(touch.absoluteX);
      startY.set(touch.absoluteY);
    },
    onTouchesMove: (event) => {
      if (!tracking.get() || busy.get()) return;
      const touch = event.allTouches[0];
      if (!claimed.get() && offset.get() > 0.5) {
        startY.set(touch.absoluteY);
        return;
      }
      const dx = Math.abs(touch.absoluteX - startX.get());
      const dy = touch.absoluteY - startY.get();
      if (!claimed.get()) {
        if ((dx > PULL_MARK.slop && dx > dy) || dy < -PULL_MARK.claim) {
          tracking.set(false);
          pull.set(0);
          if (CLAIMS_PULL) GestureStateManager.fail(event.handlerTag);
          return;
        }
        if (CLAIMS_PULL && dy > PULL_MARK.claim && dy > dx) {
          claimed.set(true);
          GestureStateManager.activate(event.handlerTag);
        }
      }
      pull.set(pullProgress(dy));
    },
    onTouchesUp: release,
    onTouchesCancel: release,
    onFinalize: release,
  });

  const badge = useAnimatedStyle(() => {
    const p = pull.get();
    return {
      opacity: Math.min(1, p * 3),
      transform: [{ translateY: calm ? PULL_MARK.travel : -PULL_MARK.size + (PULL_MARK.size + PULL_MARK.travel) * p }, { scale: calm ? 1 : 0.85 + 0.15 * p }],
    };
  });
  const first = useDotStyle(pull, press, 0);
  const second = useDotStyle(pull, press, 1);
  const third = useDotStyle(pull, press, 2);
  const fourth = useDotStyle(pull, press, 3);

  return (
    <GestureDetector gesture={watch}>
      <View collapsable={false} style={{ flex: 1, overflow: 'hidden' }}>
        {children}
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', top: top - PULL_MARK.size / 2, alignSelf: 'center' }, badge]}>
          <BrandMark size={PULL_MARK.size} dotStyles={[first, second, third, fourth]} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
