import { useEffect, useLayoutEffect, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SWIPE_DISMISS_SLOP, swipeDismissDirection } from '@clube-do-jogo/domain';
import { RELEASE_SPRING } from '@/lib/motion';
import { decorPanel, pressedStyle, radii, spacing, themedStyles, useNativeTheme } from '@/theme';
import { tabBarSpace } from './tab-bar-core';

const VISIBLE_MS = 6000;
const EXIT_TIMING = { duration: 200 } as const;

export interface SnackbarMessage {
  text: string;
  action?: { label: string; onPress: () => void };
}

export function Snackbar({ message, onClose, bottom }: { message: SnackbarMessage; onClose: () => void; bottom?: number }) {
  const styles = useStyles();
  const { reduceMotion } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const { text, action } = message;

  const { width: screenWidth } = useWindowDimensions();
  const [held, setHeld] = useState<SnackbarMessage | null>(null);
  const offset = useSharedValue(0);
  const opacity = useSharedValue(1);
  const width = useSharedValue(0);
  const dragging = held === message;

  useEffect(() => {
    if (dragging) return;
    const timer = setTimeout(onClose, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [dragging, message, onClose]);

  useLayoutEffect(() => {
    offset.set(0);
    opacity.set(1);
  }, [message, offset, opacity]);

  const hold = () => setHeld(message);
  const release = () => setHeld(null);

  const pan = Gesture.Pan()
    .activeOffsetX([-SWIPE_DISMISS_SLOP, SWIPE_DISMISS_SLOP])
    .failOffsetY([-SWIPE_DISMISS_SLOP, SWIPE_DISMISS_SLOP])
    .onStart(() => {
      'worklet';
      scheduleOnRN(hold);
    })
    .onUpdate(event => {
      'worklet';
      offset.set(event.translationX);
    })
    .onEnd((event, success) => {
      'worklet';
      const direction = success ? swipeDismissDirection(event.translationX, event.velocityX, width.get()) : 0;
      if (!direction) {
        offset.set(reduceMotion ? withTiming(0, { duration: 0 }) : withSpring(0, RELEASE_SPRING));
        scheduleOnRN(release);
        return;
      }
      if (!reduceMotion) offset.set(withTiming(direction * screenWidth, EXIT_TIMING));
      opacity.set(withTiming(0, EXIT_TIMING, finished => {
        'worklet';
        if (finished) scheduleOnRN(onClose);
      }));
    });

  const swipeStyle = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: offset.get() }] }));

  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom: bottom ?? tabBarSpace(insets.bottom) + spacing.md }]}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.swipe, swipeStyle]} onLayout={event => width.set(event.nativeEvent.layout.width)}>
          <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(180)} style={styles.bar}>
            <Text style={styles.text} numberOfLines={3} accessibilityRole="alert" accessibilityLiveRegion="polite">{text}</Text>
            {action ? (
              <Pressable
                onPress={() => {
                  onClose();
                  action.onPress();
                }}
                accessibilityRole="button"
                style={pressedStyle(styles.action)}
              >
                <Text style={styles.actionLabel}>{action.label}</Text>
              </Pressable>
            ) : null}
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  dock: { position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center' },
  swipe: { width: '100%', maxWidth: 420 },
  bar: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surface,
    ...decorPanel(decor, 'dialog'),
  },
  text: { flex: 1, paddingVertical: spacing.sm, fontSize: 14, fontWeight: '600', color: colors.foreground },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  actionLabel: { fontSize: 14, fontWeight: '800', color: colors.violet300 },
}));
