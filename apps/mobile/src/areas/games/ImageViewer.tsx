import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture, useExclusiveGestures } from 'react-native-gesture-handler';
import PagerView from 'react-native-pager-view';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { swipeDismissDirection } from '@clube-do-jogo/domain';
import { goBack } from '@/lib/nav';
import { imageUrl } from '@/platform/config';
import { timing } from '@/theme/motion';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { bounded, GAME_GALLERY_MAX } from '@/ui/bounded';
import { prefetchWindow, VIEWER_PREFETCH_RADIUS } from '@/ui/prefetch-window';

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

function clamp(value: number, limit: number) {
  'worklet';
  return Math.min(limit, Math.max(-limit, value));
}

function ZoomableImage({ uri, fallback, preview, label, width, height, onZoomChange, onDismiss, onTap }: { uri: string; fallback?: string; preview?: string; label: string; width: number; height: number; onZoomChange: (zoomed: boolean) => void; onDismiss: () => void; onTap: () => void }) {
  const scale = useSharedValue(1);
  const start = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const drop = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);
  const [shown, setShown] = useState(uri);

  const report = (next: boolean) => {
    setZoomed(next);
    onZoomChange(next);
  };

  const settle = (target: number) => {
    'worklet';
    const s = Math.min(MAX_SCALE, Math.max(1, target));
    scale.set(withTiming(s, timing.open));
    if (s === 1) {
      x.set(withTiming(0, timing.open));
      y.set(withTiming(0, timing.open));
    } else {
      x.set(withTiming(clamp(x.get(), ((s - 1) * width) / 2), timing.open));
      y.set(withTiming(clamp(y.get(), ((s - 1) * height) / 2), timing.open));
    }
    scheduleOnRN(report, s > 1);
  };

  const pinch = usePinchGesture({
    onBegin: () => {
      start.set(scale.get());
    },
    onUpdate: (e) => {
      scale.set(Math.max(0.8, Math.min(MAX_SCALE * 1.2, start.get() * e.scale)));
    },
    onDeactivate: () => {
      settle(scale.get());
    },
  });

  const move = usePanGesture({
    enabled: zoomed,
    onBegin: () => {
      fromX.set(x.get());
      fromY.set(y.get());
    },
    onUpdate: (e) => {
      const s = scale.get();
      x.set(clamp(fromX.get() + e.translationX, ((s - 1) * width) / 2));
      y.set(clamp(fromY.get() + e.translationY, ((s - 1) * height) / 2));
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
      if (swipeDismissDirection(e.translationY, e.velocityY, height) !== 0) scheduleOnRN(onDismiss);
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
        x.set(withTiming(clamp((width / 2 - e.x) * (s - 1), ((s - 1) * width) / 2), timing.open));
        y.set(withTiming(clamp((height / 2 - e.y) * (s - 1), ((s - 1) * height) / 2), timing.open));
        scheduleOnRN(report, true);
      }
    },
  });

  const singleTap = useTapGesture({
    onDeactivate: () => {
      scheduleOnRN(onTap);
    },
  });

  const taps = useExclusiveGestures(doubleTap, singleTap);
  const gesture = useSimultaneousGestures(pinch, move, dismiss, taps);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() + drop.get() }, { scale: scale.get() }],
    opacity: 1 - Math.min(0.6, Math.abs(drop.get()) / (height * 1.2)),
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false} style={{ width, height }} accessible accessibilityRole="image" accessibilityLabel={label}>
        <Animated.View style={[{ width, height }, style]}>
          <Image source={shown} placeholder={preview ? { uri: preview } : undefined} placeholderContentFit="contain" contentFit="contain" cachePolicy="memory-disk" style={{ width, height }} priority="high" onError={() => fallback && shown !== fallback && setShown(fallback)} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Press label={label} onPress={onPress} className="size-10 items-center justify-center rounded-full bg-black/50">
      <Icon name={icon} size={20} color="#ffffff" />
    </Press>
  );
}

export interface ViewerAction {
  label: string | ((index: number) => string);
  icon: IconName;
  onSelect: (index: number) => void;
}

export function ImageViewer({ images, previews, title, initial = 0, action, labelFor, fallback, onClose }: { images: readonly string[]; previews?: readonly string[]; title: string; initial?: number; action?: ViewerAction; labelFor: (index: number) => string; fallback?: string; onClose?: () => void }) {
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const start = Math.min(Math.max(0, initial), Math.max(0, images.length - 1));
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const closing = useRef(false);
  const actionLabel = typeof action?.label === 'function' ? action.label(index) : (action?.label ?? '');

  useEffect(() => {
    const near = prefetchWindow(images, index, VIEWER_PREFETCH_RADIUS);
    if (near.length) void Image.prefetch(near, 'memory-disk');
  }, [images, index]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (onClose) onClose();
    else goBack();
  };

  return (
    <View className="flex-1" style={{ backgroundColor: '#000000' }}>
      <StatusBar style="light" hidden={!chrome} />
      <PagerView style={{ flex: 1 }} initialPage={start} scrollEnabled={!zoomed} onPageSelected={(e) => setIndex(e.nativeEvent.position)}>
        {bounded(images, GAME_GALLERY_MAX).map((uri, i) => (
          <View key={`${uri}-${i}`} collapsable={false} style={{ width, height }}>
            <ZoomableImage uri={uri} fallback={fallback} preview={previews?.[i]} label={labelFor(i)} width={width} height={height} onZoomChange={setZoomed} onDismiss={close} onTap={() => setChrome((v) => !v)} />
          </View>
        ))}
      </PagerView>
      {chrome ? (
        <>
          <View className="absolute inset-x-0 flex-row items-center justify-between gap-3 px-3" style={{ top: top + 8 }}>
            <Round icon="x" label="Fechar" onPress={close} />
            <Text numberOfLines={1} className="min-w-0 flex-1 text-center text-subhead font-semibold" style={{ color: '#ffffff' }}>
              {images.length > 1 ? `${index + 1} de ${images.length}` : title}
            </Text>
            <View className="size-10" />
          </View>
          {action ? (
            <View className="absolute inset-x-0 items-center px-4" style={{ bottom: bottom + 20 }}>
              <Press label={actionLabel} onPress={() => action.onSelect(index)} className="h-11 max-w-full flex-row items-center gap-2 rounded-full bg-black/55 px-5">
                <Icon name={action.icon} size={18} color="#ffffff" />
                <Text numberOfLines={1} className="shrink text-body font-semibold" style={{ color: '#ffffff' }}>
                  {actionLabel}
                </Text>
              </Press>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

export function PhotoViewer({ src, largeSrc = src, label, title, children }: { src: string | null | undefined; largeSrc?: string | null; label: string; title: string; children: ReactNode }) {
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
        {open ? (
          <GestureHandlerRootView style={{ flex: 1 }}>
            <ImageViewer images={[large]} fallback={small} title={title} labelFor={() => title} onClose={() => setOpen(false)} />
          </GestureHandlerRootView>
        ) : null}
      </Modal>
    </>
  );
}
