import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { GestureDetector, GestureHandlerRootView, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { swipeDismissDirection } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { timing } from '@/theme/motion';
import { Icon, Press } from '@/ui/base';

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

function limit(value: number, room: number) {
  'worklet';
  return Math.min(room, Math.max(-room, value));
}

function Stage({ uri, fallback, title, onClose }: { uri: string; fallback: string; title: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const [shown, setShown] = useState(uri);
  const { top } = useSafeAreaInsets();
  const [zoomed, setZoomed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const scale = useSharedValue(1);
  const from = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const drop = useSharedValue(0);

  const settle = (target: number) => {
    'worklet';
    const s = Math.min(MAX_SCALE, Math.max(1, target));
    scale.set(withTiming(s, timing.open));
    x.set(withTiming(s === 1 ? 0 : limit(x.get(), ((s - 1) * width) / 2), timing.open));
    y.set(withTiming(s === 1 ? 0 : limit(y.get(), ((s - 1) * height) / 2), timing.open));
    scheduleOnRN(setZoomed, s > 1);
  };

  const pinch = usePinchGesture({
    onBegin: () => {
      from.set(scale.get());
    },
    onUpdate: (e) => {
      scale.set(Math.max(0.8, Math.min(MAX_SCALE * 1.2, from.get() * e.scale)));
    },
    onDeactivate: () => {
      settle(scale.get());
    },
  });

  const move = usePanGesture({
    enabled: zoomed,
    averageTouches: true,
    onBegin: () => {
      fromX.set(x.get());
      fromY.set(y.get());
    },
    onUpdate: (e) => {
      const s = scale.get();
      x.set(limit(fromX.get() + e.translationX, ((s - 1) * width) / 2));
      y.set(limit(fromY.get() + e.translationY, ((s - 1) * height) / 2));
    },
  });

  const dismiss = usePanGesture({
    enabled: !zoomed,
    activeOffsetY: [-14, 14],
    failOffsetX: [-14, 14],
    onUpdate: (e) => {
      drop.set(e.translationY);
    },
    onDeactivate: (e) => {
      if (swipeDismissDirection(e.translationY, e.velocityY, height) !== 0) scheduleOnRN(onClose);
      else drop.set(withTiming(0, timing.open));
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e) => {
      if (scale.get() > 1) settle(1);
      else {
        const s = DOUBLE_TAP_SCALE;
        scale.set(withTiming(s, timing.open));
        x.set(withTiming(limit((width / 2 - e.x) * (s - 1), ((s - 1) * width) / 2), timing.open));
        y.set(withTiming(limit((height / 2 - e.y) * (s - 1), ((s - 1) * height) / 2), timing.open));
        scheduleOnRN(setZoomed, true);
      }
    },
  });

  const singleTap = useTapGesture({
    onDeactivate: () => {
      if (scale.get() <= 1) scheduleOnRN(onClose);
    },
  });

  const taps = useExclusiveGestures(doubleTap, singleTap);
  const gesture = useSimultaneousGestures(pinch, move, dismiss, taps);

  const shade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.7, Math.abs(drop.get()) / height) }));
  const photo = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() + drop.get() }, { scale: scale.get() }] }));

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#000000' }, shade]} />
      {loaded ? null : (
        <View className="absolute inset-0 items-center justify-center">
          <ActivityIndicator color="#ffffff" />
        </View>
      )}
      <GestureDetector gesture={gesture}>
        <View collapsable={false} accessible accessibilityRole="image" accessibilityLabel={title} style={{ width, height }}>
          <Animated.View style={[{ width, height }, photo]}>
            <Image source={shown} contentFit="contain" priority="high" onLoad={() => setLoaded(true)} onError={() => (shown === fallback ? onClose() : setShown(fallback))} style={{ width, height }} />
          </Animated.View>
        </View>
      </GestureDetector>
      <View className="absolute right-3" style={{ top: top + 12 }}>
        <Press label="Fechar galeria" onPress={onClose} className="size-11 items-center justify-center rounded-full bg-black/50">
          <Icon name="x" size={20} color="#ffffff" />
        </Press>
      </View>
    </GestureHandlerRootView>
  );
}

export function ZoomablePhoto({ src, largeSrc = src, label, title, children }: { src: string | null | undefined; largeSrc?: string | null; label: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const small = imageUrl(src);
  const large = imageUrl(largeSrc) ?? small;
  if (!small || !large) return children;
  return (
    <>
      <Press label={label} feedback="scale" onPressIn={() => void Image.prefetch(large, 'memory-disk')} onPress={() => setOpen(true)} className="rounded-full">
        {children}
      </Press>
      <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        {open ? <Stage uri={large} fallback={small} title={title} onClose={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}
