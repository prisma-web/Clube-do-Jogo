import { createContext, memo, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Ionicons } from '@expo/vector-icons';
import { useScreenScroll } from './Screen';
import { useUiSignal } from '@/features/themes/scene-context';
import { usePressCancelledByDrag } from '@/hooks/use-press-cancelled-by-drag';
import { RELEASE_SPRING, TAP_TIMING } from '@/lib/motion';
import { radii, spacing, themedStyles, useNativeTheme, useThemeColors } from '@/theme';
import {
  SWIPE_ACTIVATE,
  SWIPE_FAIL,
  isNearScreenEdge,
  swipeCommitIndex,
  swipeEntranceOffset,
  swipeLeaveOffset,
  swipeNeighbour,
  swipePanelOffset,
  swipePanelOpacity,
} from './swipe-tabs-core';

type IconName = keyof typeof Ionicons.glyphMap;

export type SwipeTabOption<T extends string> = {
  value: T;
  label: string;
  icon?: IconName;
  iconRotation?: '0deg' | '90deg';
  count?: number;
  accessibilityLabel?: string;
};

const QUICK = { duration: 200 } as const;
const LEAVE = { duration: 110 } as const;
const ENTRANCE_LIMIT_MS = 900;

export function useSlidingIndicator(index: number, segmentWidth: number, step = segmentWidth) {
  const { reduceMotion } = useNativeTheme();
  const offset = useSharedValue(index * step);
  const measuredStep = useRef(step);
  useEffect(() => {
    const target = index * step;
    const resized = measuredStep.current !== step;
    measuredStep.current = step;
    offset.set(reduceMotion || resized ? target : withTiming(target, TAP_TIMING));
  }, [index, offset, reduceMotion, step]);
  return useAnimatedStyle(() => ({ width: segmentWidth, transform: [{ translateX: offset.get() }] }));
}

export function SegmentedTabs<T extends string>({ options, value, onChange, accessibilityLabel, style }: {
  options: ReadonlyArray<SwipeTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const playSignal = useUiSignal();
  const [width, setWidth] = useState(0);
  const inner = Math.max(0, width - BAR_PADDING * 2);
  const segmentWidth = inner / Math.max(1, options.length);
  const index = Math.max(0, options.findIndex(option => option.value === value));
  const indicatorStyle = useSlidingIndicator(index, segmentWidth);

  return (
    <View
      style={[styles.bar, style]}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {width > 0 ? <Animated.View pointerEvents="none" style={[styles.indicator, indicatorStyle]} /> : null}
      {options.map(option => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (active) return;
              playSignal('select');
              onChange(option.value);
            }}
            accessibilityRole="tab"
            accessibilityLabel={option.accessibilityLabel ?? (option.count ? `${option.label}, ${option.count}` : option.label)}
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [styles.segment, pressed && !active && styles.segmentPressed]}
          >
            {option.icon ? <Ionicons name={option.icon} size={14} color={active ? colors.violet300 : colors.zinc500} style={option.iconRotation ? { transform: [{ rotate: option.iconRotation }] } : undefined} /> : null}
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>{option.label}</Text>
            {option.count ? <Text style={[styles.count, active && styles.countActive]}>{option.count}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const SwipeParentContext = createContext<GestureType | null>(null);
const SwipePanelActiveContext = createContext(true);

export function useSwipePanelActive(): boolean {
  return useContext(SwipePanelActiveContext);
}

const PanelContent = memo(
  function PanelContent({ render }: { live: boolean; render: () => ReactNode }) {
    return render();
  },
  (_previous, next) => !next.live,
);

export function SwipePanels<T extends string>({ tabs, value, onChange, fill = false, style, children }: {
  tabs: readonly T[];
  value: T;
  onChange: (value: T) => void;
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  children: (tab: T) => ReactNode;
}) {
  const { reduceMotion } = useNativeTheme();
  const screen = useWindowDimensions();
  const parent = useContext(SwipeParentContext);
  const index = Math.max(0, tabs.indexOf(value));
  const shown = useDeferredValue(value);
  const settled = shown === value;
  const [visited, setVisited] = useState<ReadonlySet<T>>(() => new Set([value]));
  const mounted = useDeferredValue(visited);
  const width = useSharedValue(screen.width);
  const offset = useSharedValue(0);
  const opacity = useSharedValue(1);
  const entrance = useSharedValue(0);
  const screenScroll = useScreenScroll();
  const panelsRef = useRef<View>(null);
  const placed = useRef(shown);
  const pressGuard = usePressCancelledByDrag();

  if (!visited.has(shown)) setVisited(new Set([...visited, shown]));

  useLayoutEffect(() => {
    if (!settled) return;
    const direction = entrance.get();
    entrance.set(0);
    if (direction === 0) {
      offset.set(0);
      opacity.set(1);
      return;
    }
    if (reduceMotion) {
      offset.set(0);
      opacity.set(0);
      opacity.set(withTiming(1, QUICK));
      return;
    }
    offset.set(swipeEntranceOffset(width.get(), direction > 0 ? 1 : -1));
    opacity.set(0);
    offset.set(withSpring(0, RELEASE_SPRING));
    opacity.set(withSpring(1, RELEASE_SPRING));
  }, [entrance, offset, opacity, reduceMotion, settled, value, width]);

  useLayoutEffect(() => {
    if (placed.current === shown) return;
    placed.current = shown;
    if (!fill) screenScroll?.revealPanel(panelsRef.current);
  }, [fill, screenScroll, shown]);

  const count = tabs.length;
  const screenWidth = screen.width;

  function prepare(next: number) {
    const tab = tabs[next];
    if (tab !== undefined) setVisited(current => (current.has(tab) ? current : new Set([...current, tab])));
  }

  function commit(next: number) {
    const tab = tabs[next];
    if (tab !== undefined) onChange(tab);
  }

  const gesture = Gesture.Pan()
    .activeOffsetX([-SWIPE_ACTIVATE, SWIPE_ACTIVATE])
    .failOffsetY([-SWIPE_FAIL, SWIPE_FAIL])
    .onTouchesDown((event, manager) => {
      const touch = event.allTouches[0];
      if (event.numberOfTouches > 1 || (touch && isNearScreenEdge(touch.absoluteX, screenWidth))) manager.fail();
    })
    .onStart(event => {
      const next = swipeNeighbour(index, count, event.translationX);
      if (next !== null) scheduleOnRN(prepare, next);
    })
    .onUpdate(event => {
      if (reduceMotion) return;
      const hasNeighbour = swipeNeighbour(index, count, event.translationX) !== null;
      const moved = swipePanelOffset(event.translationX, width.get(), hasNeighbour);
      offset.set(moved);
      opacity.set(swipePanelOpacity(moved, width.get()));
    })
    .onEnd(event => {
      const next = swipeCommitIndex(index, count, event.translationX, event.velocityX, width.get());
      if (next !== index) {
        const direction = event.translationX < 0 ? 1 : -1;
        entrance.set(direction);
        opacity.set(withSequence(withTiming(0, LEAVE), withDelay(ENTRANCE_LIMIT_MS, withTiming(1, QUICK))));
        if (!reduceMotion) {
          offset.set(withSequence(
            withTiming(swipeLeaveOffset(offset.get(), direction), LEAVE),
            withDelay(ENTRANCE_LIMIT_MS, withTiming(0, QUICK)),
          ));
        }
        scheduleOnRN(commit, next);
        return;
      }
      offset.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
      opacity.set(reduceMotion ? 1 : withSpring(1, RELEASE_SPRING));
    });
  const pan = parent ? gesture.blocksExternalGesture(parent) : gesture;

  const activeStyle = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: offset.get() }] }));

  return (
    <SwipeParentContext.Provider value={pan}>
      <GestureDetector gesture={pan}>
        <View
          ref={panelsRef}
          {...pressGuard}
          style={[fill ? panelStyles.fill : panelStyles.grow, style]}
          onLayout={event => width.set(event.nativeEvent.layout.width)}
          collapsable={false}
        >
          <Animated.View style={[fill && panelStyles.fill, activeStyle]}>
            {tabs.map(tab => {
              const active = tab === shown;
              if (!active && !mounted.has(tab)) return null;
              return (
                <View
                  key={tab}
                  pointerEvents={active ? 'auto' : 'none'}
                  accessibilityElementsHidden={!active}
                  importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
                  style={[(fill || !active) && StyleSheet.absoluteFill, !active && panelStyles.hidden]}
                >
                  <SwipePanelActiveContext.Provider value={active}>
                    <PanelContent live={active && settled} render={() => children(tab)} />
                  </SwipePanelActiveContext.Provider>
                </View>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>
    </SwipeParentContext.Provider>
  );
}

export function SwipeTabs<T extends string>({ options, value, onChange, fill, accessibilityLabel, barStyle, style, children }: {
  options: ReadonlyArray<SwipeTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  fill?: boolean;
  accessibilityLabel?: string;
  barStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  children: (tab: T) => ReactNode;
}) {
  const tabs = useMemo(() => options.map(option => option.value), [options]);
  return (
    <>
      <SegmentedTabs options={options} value={value} onChange={onChange} accessibilityLabel={accessibilityLabel} style={barStyle} />
      <SwipePanels tabs={tabs} value={value} onChange={onChange} fill={fill} style={style}>{children}</SwipePanels>
    </>
  );
}

const BAR_PADDING = 3;

const panelStyles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  hidden: { opacity: 0 },
});

const useStyles = themedStyles(colors => ({
  bar: { flexDirection: 'row', borderRadius: radii.full, backgroundColor: colors.surfaceDeep, padding: BAR_PADDING },
  indicator: { position: 'absolute', top: BAR_PADDING, bottom: BAR_PADDING, left: BAR_PADDING, borderRadius: radii.full, backgroundColor: colors.selected },
  segment: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, borderRadius: radii.full },
  segmentPressed: { opacity: 0.7 },
  label: { fontSize: 13, fontWeight: '600', color: colors.zinc400, flexShrink: 1 },
  count: { fontSize: 13, fontWeight: '800', color: colors.zinc400, fontVariant: ['tabular-nums'] },
  countActive: { color: colors.violet300 },
  labelActive: { color: colors.foreground, fontWeight: '800' },
}));
