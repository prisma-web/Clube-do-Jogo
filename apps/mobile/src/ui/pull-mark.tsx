import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Platform, RefreshControl, View, type NativeScrollEvent, type NativeSyntheticEvent, type RefreshControlProps } from 'react-native';
import { GestureDetector, GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { PULL_MARK, pullDotsLit, pullProgress } from '@clube-do-jogo/domain';
import { timing } from '@/theme/motion';
import { BrandMarkLive, useBrandMarkMotion, type BrandDot } from './brand-live';
import { brandStrike } from './brand-sound';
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

function useDot(): BrandDot {
  return { light: useSharedValue<number>(PULL_MARK.idleDot), pop: useSharedValue(1) };
}

export function PullMark({ refresh, offset, top = 0, children }: { refresh: Refresh; offset: SharedValue<number>; top?: number; children: ReactNode }) {
  const { refreshing, start } = refresh;
  const calm = useCalm();
  const pull = useSharedValue(0);
  const breath = useSharedValue(0);
  const busy = useSharedValue(false);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const tracking = useSharedValue(false);
  const claimed = useSharedValue(false);
  const motion = useBrandMarkMotion();
  const { press, play, finish, playAt } = motion;
  const dots = [useDot(), useDot(), useDot(), useDot()];
  const began = useRef(0);
  const playing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useAnimatedReaction(
    () => pullDotsLit(pull.get()),
    (lit, before) => {
      const was = before ?? 0;
      dots.forEach((dot, index) => {
        if (index < lit && index >= was) {
          dot.light.set(withTiming(1, { duration: PULL_MARK.popMs }));
          if (!calm) dot.pop.set(withSequence(withTiming(PULL_MARK.popScale, { duration: PULL_MARK.popMs }), withTiming(1, { duration: PULL_MARK.popMs })));
        } else if (index >= lit && index < was) dot.light.set(PULL_MARK.idleDot);
      });
      const armed = lit === PULL_MARK.dots && !busy.get();
      if (armed && was < PULL_MARK.dots && !calm) breath.set(withRepeat(withSequence(withTiming(1, { duration: PULL_MARK.breatheMs }), withTiming(0, { duration: PULL_MARK.breatheMs })), -1));
      else if (!armed && was === PULL_MARK.dots) {
        cancelAnimation(breath);
        breath.set(0);
      }
    },
  );

  useEffect(() => {
    if (refreshing) {
      busy.set(true);
      cancelAnimation(breath);
      breath.set(0);
      pull.set(1);
      began.current = Date.now();
      brandStrike(0);
      if (!calm) {
        press(0);
        playing.current = setTimeout(play, PULL_MARK.playAfterMs);
      }
    } else if (busy.get()) {
      busy.set(false);
      if (calm) {
        pull.set(withDelay(PULL_MARK.minPlayMs, withTiming(0, timing.fade)));
        return;
      }
      const wait = Math.max(0, PULL_MARK.playAfterMs + PULL_MARK.minPlayMs - (Date.now() - began.current));
      const end = setTimeout(() => {
        clearTimeout(playing.current);
        if (playAt.get() < 0) play();
        finish(() => pull.set(0));
      }, wait);
      return () => clearTimeout(end);
    }
  }, [refreshing, calm, busy, pull, breath, press, play, finish, playAt]);

  useEffect(() => () => clearTimeout(playing.current), []);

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
      transform: [{ translateY: calm ? PULL_MARK.travel : -PULL_MARK.size + (PULL_MARK.size + PULL_MARK.travel) * p }, { scale: calm ? 1 : (0.85 + 0.15 * p) * (1 + PULL_MARK.breathe * breath.get()) }],
    };
  });

  return (
    <GestureDetector gesture={watch}>
      <View collapsable={false} style={{ flex: 1, overflow: 'hidden' }}>
        {children}
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', top: top - PULL_MARK.size / 2, alignSelf: 'center' }, badge]}>
          <BrandMarkLive motion={motion} size={PULL_MARK.size} dots={dots} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
