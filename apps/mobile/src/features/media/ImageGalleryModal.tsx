import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useLoaderVisible } from '@/hooks/use-loader-visible';
import { IMAGE_ARRIVAL_MS } from '@/lib/image-arrival';
import { TAP_TIMING } from '@/lib/motion';
import { themedStyles, useNativeTheme, useThemeColors, radii, spacing } from '@/theme';
import {
  clampPan,
  clampZoom,
  dismissProgress,
  doubleTapTarget,
  galleryCounter,
  MAX_ZOOM,
  MIN_ZOOM,
  pageStride,
  pagerDrag,
  pagerTarget,
  pinchPan,
  shouldDismiss,
  type Size,
} from './gallery-zoom';

const SETTLE = { damping: 30, stiffness: 320, mass: 1, overshootClamping: true } as const;

const LEAVE = { ...TAP_TIMING, reduceMotion: ReduceMotion.Never } as const;
const LEAVE_SCALE = 0.92;
const COAST_SECONDS = 0.08;

type DragMode = 'none' | 'page' | 'dismiss' | 'pan';

export function ImageGalleryModal({ visible, title, images, activeIndex, onActiveIndexChange, onClose }: {
  visible: boolean;
  title: string;
  images: string[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { reduceMotion } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const stage: Size = { width: window.width, height: window.height };
  const count = images.length;
  const index = Math.max(0, Math.min(count - 1, activeIndex));
  const stride = pageStride(stage.width);
  const activeUrl = images[index];

  const [barsVisible, setBarsVisible] = useState(true);
  const sizes = useRef(new Map<string, Size>());

  const offsetX = useSharedValue(-index * stride);
  const targetIndex = useSharedValue(index);
  const dismissY = useSharedValue(0);
  const presence = useSharedValue(1);
  const leaving = useSharedValue(false);
  const zoom = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const activeSize = useSharedValue<Size | null>(null);
  const bars = useSharedValue(1);
  const mode = useSharedValue<DragMode>('none');
  const pinching = useSharedValue(false);
  const zoomStart = useSharedValue(1);
  const panStart = useSharedValue({ x: 0, y: 0 });
  const focalStart = useSharedValue({ x: 0, y: 0 });

  useEffect(() => {
    zoom.set(1);
    panX.set(0);
    panY.set(0);
    activeSize.set(sizes.current.get(activeUrl) ?? null);
    if (targetIndex.value !== index) {
      const adjacent = Math.abs(targetIndex.value - index) === 1;
      targetIndex.set(index);
      offsetX.set(reduceMotion || !adjacent ? -index * stride : withSpring(-index * stride, SETTLE));
    }
  }, [activeSize, activeUrl, index, offsetX, panX, panY, reduceMotion, stride, targetIndex, zoom]);

  useEffect(() => {
    offsetX.set(-targetIndex.value * stride);
  }, [offsetX, stride, targetIndex]);

  useEffect(() => {
    bars.set(withTiming(barsVisible ? 1 : 0, { duration: reduceMotion ? 0 : 180 }));
  }, [bars, barsVisible, reduceMotion]);

  const reportSize = useCallback((url: string, size: Size) => {
    sizes.current.set(url, size);
    if (url === images[targetIndex.value]) activeSize.set(size);
  }, [activeSize, images, targetIndex]);

  const toggleBars = useCallback(() => setBarsVisible(current => !current), []);

  if (!visible || !count) return null;

  const select = (next: number) => {
    const clamped = Math.max(0, Math.min(count - 1, next));
    if (clamped !== index) onActiveIndexChange(clamped);
  };

  const leave = (velocityY: number) => {
    'worklet';
    if (leaving.value) return;
    leaving.set(true);
    if (!reduceMotion) dismissY.set(withTiming(dismissY.value + velocityY * COAST_SECONDS, LEAVE));
    presence.set(withTiming(0, LEAVE, finished => {
      if (finished) runOnJS(onClose)();
    }));
  };
  const close = () => leave(0);

  const pan = Gesture.Pan()
    .maxPointers(1)
    .minDistance(6)
    .onStart(() => {
      mode.set('none');
      panStart.set({ x: panX.value, y: panY.value });
    })
    .onUpdate(event => {
      if (pinching.value || leaving.value) return;
      if (mode.value === 'none') {
        if (zoom.value > MIN_ZOOM + 0.01) mode.set('pan');
        else if (event.translationX === 0 && event.translationY === 0) return;
        else mode.set(Math.abs(event.translationX) >= Math.abs(event.translationY) ? 'page' : 'dismiss');
      }
      if (mode.value === 'page') {
        offsetX.set(-targetIndex.value * stride + pagerDrag(event.translationX, targetIndex.value, count));
      } else if (mode.value === 'dismiss') {
        dismissY.set(event.translationY);
      } else {
        const next = clampPan(
          { x: panStart.value.x + event.translationX, y: panStart.value.y + event.translationY },
          zoom.value,
          stage,
          activeSize.value,
        );
        panX.set(next.x);
        panY.set(next.y);
      }
    })
    .onEnd(event => {
      if (leaving.value) return;
      if (mode.value === 'page') {
        const next = pagerTarget(targetIndex.value, count, event.translationX, event.velocityX, stage.width);
        offsetX.set(withSpring(-next * stride, { ...SETTLE, velocity: event.velocityX }));
        if (next !== targetIndex.value) {
          targetIndex.set(next);
          runOnJS(onActiveIndexChange)(next);
        }
      } else if (mode.value === 'dismiss') {
        if (shouldDismiss(event.translationY, event.velocityY)) leave(event.velocityY);
        else dismissY.set(withSpring(0, { ...SETTLE, velocity: event.velocityY }));
      } else if (mode.value === 'pan') {
        const bounds = clampPan({ x: 1e6, y: 1e6 }, zoom.value, stage, activeSize.value);
        panX.set(withDecay({ velocity: event.velocityX, clamp: [-bounds.x, bounds.x] }));
        panY.set(withDecay({ velocity: event.velocityY, clamp: [-bounds.y, bounds.y] }));
      }
      mode.set('none');
    });

  const pinch = Gesture.Pinch()
    .onStart(event => {
      pinching.set(true);
      zoomStart.set(zoom.value);
      panStart.set({ x: panX.value, y: panY.value });
      focalStart.set({ x: event.focalX - stage.width / 2, y: event.focalY - stage.height / 2 });
    })
    .onUpdate(event => {
      const next = Math.max(MIN_ZOOM * 0.8, Math.min(MAX_ZOOM * 1.2, zoomStart.value * event.scale));
      const focal = { x: event.focalX - stage.width / 2, y: event.focalY - stage.height / 2 };
      const moved = pinchPan(panStart.value, zoomStart.value, focalStart.value, focal, next);
      zoom.set(next);
      panX.set(moved.x);
      panY.set(moved.y);
    })
    .onEnd(() => {
      const settled = clampZoom(zoom.value);
      const target = clampPan({ x: panX.value, y: panY.value }, settled, stage, activeSize.value);
      zoom.set(withSpring(settled, SETTLE));
      panX.set(withSpring(target.x, SETTLE));
      panY.set(withSpring(target.y, SETTLE));
    })
    .onFinalize(() => {
      pinching.set(false);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(300)
    .maxDistance(40)
    .onEnd(event => {
      const point = { x: event.x - stage.width / 2, y: event.y - stage.height / 2 };
      const target = doubleTapTarget(point, zoom.value, stage, activeSize.value);
      const animate = (value: number) => (reduceMotion ? value : withTiming(value, { duration: 260 }));
      zoom.set(animate(target.zoom));
      panX.set(animate(target.pan.x));
      panY.set(animate(target.pan.y));
    });

  const singleTap = Gesture.Tap()
    .maxDistance(12)
    .requireExternalGestureToFail(doubleTap)
    .onEnd(() => {
      runOnJS(toggleBars)();
    });

  const gesture = Gesture.Simultaneous(Gesture.Simultaneous(pinch, pan), Gesture.Exclusive(doubleTap, singleTap));

  const mounted = [index - 1, index, index + 1].filter(slide => slide >= 0 && slide < count);

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <GestureHandlerRootView style={styles.root}>
        <Backdrop dismissY={dismissY} presence={presence} height={stage.height} />
        <GestureDetector gesture={gesture}>
          <Animated.View style={StyleSheet.absoluteFill} accessible={false}>
            <Track offsetX={offsetX}>
              {mounted.map(slide => (
                <Slide
                  key={slide}
                  url={images[slide]}
                  left={slide * stride}
                  stage={stage}
                  active={slide === index}
                  label={`Imagem ${slide + 1} de ${count} de ${title}`}
                  zoom={zoom}
                  panX={panX}
                  panY={panY}
                  dismissY={dismissY}
                  presence={presence}
                  shrinks={!reduceMotion}
                  onSize={reportSize}
                />
              ))}
            </Track>
          </Animated.View>
        </GestureDetector>

        <Bars bars={bars} dismissY={dismissY} presence={presence} visible={barsVisible}>
          <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Fechar galeria" hitSlop={8} style={styles.roundButton}>
              <Ionicons name="chevron-back" size={24} color={colors.white} />
            </Pressable>
            <View style={styles.titleBlock}>
              <Text style={styles.title} numberOfLines={1}>{title}</Text>
              {count > 1 ? <Text style={styles.counter}>{galleryCounter(index, count)}</Text> : null}
            </View>
            <View style={styles.roundButtonSpacer} />
          </View>

          {count > 1 ? (
            <View style={[styles.bottomBar, { paddingBottom: insets.bottom + spacing.sm }]}>
              <Pressable onPress={() => select(index - 1)} disabled={index === 0} accessibilityRole="button" accessibilityLabel="Imagem anterior" style={[styles.roundButton, index === 0 && styles.disabled]}>
                <Ionicons name="chevron-back" size={22} color={colors.white} />
              </Pressable>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbRow} contentContainerStyle={styles.thumbContent}>
                {images.map((url, thumb) => (
                  <Pressable key={thumb} onPress={() => select(thumb)} accessibilityRole="button" accessibilityLabel={`Abrir imagem ${thumb + 1}`} accessibilityState={{ selected: thumb === index }}>
                    <Image source={{ uri: url }} style={[styles.thumb, thumb === index && styles.thumbActive]} contentFit="cover" recyclingKey={`${thumb}`} />
                  </Pressable>
                ))}
              </ScrollView>
              <Pressable onPress={() => select(index + 1)} disabled={index === count - 1} accessibilityRole="button" accessibilityLabel="Próxima imagem" style={[styles.roundButton, index === count - 1 && styles.disabled]}>
                <Ionicons name="chevron-forward" size={22} color={colors.white} />
              </Pressable>
            </View>
          ) : null}
        </Bars>
      </GestureHandlerRootView>
    </Modal>
  );
}

function Backdrop({ dismissY, presence, height }: { dismissY: SharedValue<number>; presence: SharedValue<number>; height: number }) {
  const styles = useStyles();
  const style = useAnimatedStyle(() => ({ opacity: presence.value * dismissProgress(dismissY.value, height).backdrop }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, style]} />;
}

function Track({ offsetX, children }: { offsetX: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: offsetX.value }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

function Bars({ bars, dismissY, presence, visible, children }: { bars: SharedValue<number>; dismissY: SharedValue<number>; presence: SharedValue<number>; visible: boolean; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: presence.value * bars.value * (dismissY.value === 0 ? 1 : 0) }));
  return (
    <Animated.View pointerEvents={visible ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, styles.bars, style]}>
      {children}
    </Animated.View>
  );
}

function Slide({ url, left, stage, active, label, zoom, panX, panY, dismissY, presence, shrinks, onSize }: {
  url: string;
  left: number;
  stage: Size;
  active: boolean;
  label: string;
  zoom: SharedValue<number>;
  panX: SharedValue<number>;
  panY: SharedValue<number>;
  dismissY: SharedValue<number>;
  presence: SharedValue<number>;
  shrinks: boolean;
  onSize: (url: string, size: Size) => void;
}) {
  const colors = useThemeColors();
  const [loaded, setLoaded] = useState(false);
  const slow = useLoaderVisible(!loaded);

  const style = useAnimatedStyle(() => {
    if (!active) return { opacity: presence.value, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const dismiss = dismissProgress(dismissY.value, stage.height);
    const leaveScale = shrinks ? LEAVE_SCALE + (1 - LEAVE_SCALE) * presence.value : 1;
    return {
      opacity: presence.value,
      transform: [
        { translateX: panX.value },
        { translateY: panY.value + dismissY.value },
        { scale: zoom.value * dismiss.scale * leaveScale },
      ],
    };
  });

  return (
    <View style={[styles.slide, { left, width: stage.width, height: stage.height }]}>
      {!loaded && slow ? <ActivityIndicator color={colors.white} style={StyleSheet.absoluteFill} /> : null}
      <Animated.View style={[StyleSheet.absoluteFill, style]}>
        <Image
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          transition={slow ? IMAGE_ARRIVAL_MS : 0}
          onLoad={event => {
            setLoaded(true);
            onSize(url, { width: event.source.width, height: event.source.height });
          }}
          onError={() => setLoaded(true)}
          accessibilityLabel={label}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  slide: { position: 'absolute', top: 0, overflow: 'hidden' },
  bars: { justifyContent: 'space-between' },
});

const useStyles = themedStyles(colors => ({
  root: { flex: 1 },
  backdrop: { backgroundColor: colors.black },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm, backgroundColor: 'rgba(0,0,0,0.45)' },
  titleBlock: { flex: 1, alignItems: 'center' },
  title: { color: colors.white, fontSize: 15, fontWeight: '700' },
  counter: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'], marginTop: 1 },
  roundButton: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  roundButtonSpacer: { width: 44 },
  disabled: { opacity: 0.35 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, paddingTop: spacing.sm, backgroundColor: 'rgba(0,0,0,0.45)' },
  thumbRow: { flex: 1, maxHeight: 56 },
  thumbContent: { gap: spacing.sm, paddingHorizontal: spacing.xs, alignItems: 'center' },
  thumb: { width: 64, height: 44, borderRadius: radii.sm, opacity: 0.55, backgroundColor: colors.zinc900 },
  thumbActive: { opacity: 1, borderWidth: 2, borderColor: colors.white },
}));
