import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, scrollTo, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDecay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { trailerLabels, youtubeVideoId } from '@clube-do-jogo/domain';
import { useReduceMotion } from '@/lib/motion';
import { useBottomRoom } from '@/shell/insets';
import { useRadius } from '@/theme';
import { spring, timing } from '@/theme/motion';
import { Icon } from '@/ui/base';
import { useMediaPage } from '@/ui/screen';
import { TrailerPlayer, type TrailerHandle } from './TrailerPlayer';
import { cornerPoint, miniSize, nearestCorner, projected, shouldDock, thrownAway, videoSize, type Area, type Corner, type Point } from './trailer-geometry';

export const TRAILER_BAR = 60;

const HEADER_ROOM = 56;
const ROOM_UNDER_CONTENT = 32;
const SCROLL_SLOP = 10;
const GLIDE_DRIFT = 2;
const GLIDE_LAG = 3;

export function useTrailer(url: string | null | undefined, focused: boolean) {
  const videoId = youtubeVideoId(url);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  if (playing && !focused) setPlaying(false);
  return {
    videoId,
    playing: playing && !!videoId && !unavailable,
    unavailable,
    play: () => setPlaying(true),
    stop: () => setPlaying(false),
    fail: () => {
      setPlaying(false);
      setUnavailable(true);
    },
  };
}

export function TrailerDock({ videoId, onUnavailable }: { videoId: string; onUnavailable: () => void }) {
  const { scrolled, scroller } = useMediaPage();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const room = useBottomRoom() - ROOM_UNDER_CONTENT;
  const systemReduced = useReducedMotion();
  const [preferReduced] = useReduceMotion();
  const radius = useRadius('control') + 4;
  const [height, setHeight] = useState(window.height);
  const [docked, setDocked] = useState(false);
  const video = videoSize(window.width);
  const mini = miniSize(window.width);
  const rest = insets.top + TRAILER_BAR;
  const area: Area = { width: window.width, height, top: insets.top + HEADER_ROOM, bottom: room };
  const player = useRef<TrailerHandle>(null);
  const progress = useSharedValue(0);
  const opacity = useSharedValue(0);
  const isDocked = useSharedValue(false);
  const isPlaying = useSharedValue(true);
  const corner = useSharedValue<Corner>('bottom-right');
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const grab = useSharedValue<Point>({ x: 0, y: 0 });
  const scrollStart = useSharedValue(0);
  const glide = useSharedValue(0);
  const gliding = useSharedValue(false);

  useEffect(() => {
    opacity.set(withTiming(1, timing.open));
  }, [opacity]);

  useEffect(() => {
    if (!docked) return;
    const to = cornerPoint(corner.get(), { width: window.width, height, top: insets.top + HEADER_ROOM, bottom: room }, miniSize(window.width));
    x.set(withSpring(to.x, spring.release));
    y.set(withSpring(to.y, spring.release));
  }, [docked, window.width, height, insets.top, room, corner, x, y]);

  useAnimatedReaction(
    () => shouldDock(scrolled.get(), video.height, isDocked.get(), isPlaying.get()),
    (next) => {
      if (next === isDocked.get()) return;
      isDocked.set(next);
      if (next && progress.get() === 0) {
        const to = cornerPoint(corner.get(), area, mini);
        x.set(to.x);
        y.set(to.y);
      }
      progress.set(withSpring(next ? 1 : 0, spring.release));
      scheduleOnRN(setDocked, next);
    },
  );

  const settle = () => {
    setDocked(false);
    player.current?.pause();
  };
  const dismiss = () => {
    'worklet';
    opacity.set(
      withTiming(0, timing.quick, (done) => {
        if (!done) return;
        isPlaying.set(false);
        isDocked.set(false);
        progress.set(0);
        opacity.set(1);
        scheduleOnRN(settle);
      }),
    );
  };
  const animated = !systemReduced && !preferReduced;
  const expand = () => {
    'worklet';
    scrollTo(scroller, 0, 0, animated);
  };

  useAnimatedReaction(
    () => glide.get(),
    (to, from) => {
      if (!gliding.get() || from === null) return;
      if (Math.abs(scrolled.get() - from) > GLIDE_DRIFT + Math.abs(to - from) * GLIDE_LAG) {
        gliding.set(false);
        cancelAnimation(glide);
        return;
      }
      scrollTo(scroller, 0, to, false);
    },
  );
  const scroll = usePanGesture({
    enabled: !docked,
    activeOffsetY: [-SCROLL_SLOP, SCROLL_SLOP],
    failOffsetX: [-SCROLL_SLOP, SCROLL_SLOP],
    onActivate: () => {
      const from = gliding.get() ? glide.get() : scrolled.get();
      gliding.set(false);
      cancelAnimation(glide);
      scrollStart.set(from);
      glide.set(from);
    },
    onUpdate: (e) => {
      const to = Math.max(0, scrollStart.get() - e.translationY);
      glide.set(to);
      scrollTo(scroller, 0, to, false);
    },
    onDeactivate: (e) => {
      gliding.set(true);
      glide.set(withDecay({ velocity: -e.velocityY, clamp: [0, Number.MAX_SAFE_INTEGER] }, () => gliding.set(false)));
    },
  });

  const pan = usePanGesture({
    onActivate: () => {
      cancelAnimation(x);
      cancelAnimation(y);
      grab.set({ x: x.get(), y: y.get() });
    },
    onUpdate: (e) => {
      x.set(grab.get().x + e.translationX);
      y.set(grab.get().y + e.translationY);
    },
    onDeactivate: (e) => {
      const aim = projected({ x: x.get(), y: y.get() }, { x: e.velocityX, y: e.velocityY });
      if (thrownAway(aim, area, mini)) {
        x.set(withTiming(aim.x, timing.open));
        y.set(withTiming(aim.y, timing.open));
        dismiss();
        return;
      }
      corner.set(nearestCorner(aim, area, mini));
      const to = cornerPoint(corner.get(), area, mini);
      x.set(withSpring(to.x, { ...spring.snappy, velocity: e.velocityX }));
      y.set(withSpring(to.y, { ...spring.snappy, velocity: e.velocityY }));
    },
  });
  const tap = useTapGesture({
    onActivate: () => {
      expand();
    },
  });
  const drag = useCompetingGestures(pan, tap);
  const close = useTapGesture({
    onActivate: () => {
      dismiss();
    },
  });

  const frame = useAnimatedStyle(() => {
    const p = progress.get();
    const scale = 1 + (mini.width / video.width - 1) * p;
    const inlineY = rest + video.height / 2 - scrolled.get();
    const centerX = video.width / 2 + (x.get() + mini.width / 2 - video.width / 2) * p;
    const centerY = inlineY + (y.get() + mini.height / 2 - inlineY) * p;
    return {
      opacity: opacity.get(),
      borderRadius: (radius * p) / scale,
      transform: [{ translateX: centerX - video.width / 2 }, { translateY: centerY - video.height / 2 }, { scale }],
    };
  });
  const handle = useAnimatedStyle(() => ({ opacity: opacity.get() * Math.min(1, progress.get()), transform: [{ translateX: x.get() }, { translateY: y.get() }] }));

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Animated.View
        collapsable={false}
        importantForAccessibility={docked ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={docked}
        className="absolute left-0 top-0 overflow-hidden bg-black"
        style={[{ width: video.width, height: video.height }, docked ? styles.lifted : null, frame]}
      >
        <GestureDetector gesture={scroll}>
          <View collapsable={false} style={StyleSheet.absoluteFill}>
            <TrailerPlayer ref={player} videoId={videoId} onPlaying={(on) => isPlaying.set(on)} onUnavailable={onUnavailable} />
          </View>
        </GestureDetector>
      </Animated.View>
      {docked ? (
        <Animated.View collapsable={false} className="absolute left-0 top-0" style={[mini, handle]}>
          <GestureDetector gesture={drag}>
            <View collapsable={false} accessible accessibilityRole="button" accessibilityLabel={trailerLabels.restore} onAccessibilityTap={() => scheduleOnUI(expand)} style={StyleSheet.absoluteFill} />
          </GestureDetector>
          <GestureDetector gesture={close}>
            <View collapsable={false} accessible accessibilityRole="button" accessibilityLabel={trailerLabels.close} onAccessibilityTap={() => scheduleOnUI(dismiss)} className="absolute right-0 top-0 size-11 items-center justify-center">
              <View className="size-7 items-center justify-center rounded-full bg-black/60">
                <Icon name="x" size={16} color="#ffffff" />
              </View>
            </View>
          </GestureDetector>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ lifted: { boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.45)' } });
