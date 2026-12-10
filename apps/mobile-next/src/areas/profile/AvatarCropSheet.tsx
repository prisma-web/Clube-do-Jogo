import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, useCompetingGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  AVATAR_ZOOM_MAX,
  AVATAR_ZOOM_MIN,
  AVATAR_ZOOM_STEP,
  avatarCropAfterPan,
  avatarCropAfterZoom,
  avatarCropPlacement,
  cropZoomLabel,
  DEFAULT_AVATAR_SELECTION_CROP,
  imageCropLabels,
  normalizeAvatarCrop,
  profileLabels,
  zoomValueLabel,
  type AvatarCrop,
  type AvatarImageSize,
} from '@clube-do-jogo/domain';
import { REM } from '@/theme';
import { Text } from '@/ui/base';
import { Button, ButtonRow } from '@/ui/button';
import { Sheet } from '@/ui/sheet';

const FRAME_MAX = 16 * REM;
const GUTTER = 2 * REM;
const RING = 0.25 * REM;
const THUMB = 1.5 * REM;
const ZOOM_RANGE = AVATAR_ZOOM_MAX - AVATAR_ZOOM_MIN;

function zoomAt(x: number, width: number) {
  'worklet';
  const share = Math.min(1, Math.max(0, (x - THUMB / 2) / Math.max(1, width - THUMB)));
  return AVATAR_ZOOM_MIN + Math.round((share * ZOOM_RANGE) / AVATAR_ZOOM_STEP) * AVATAR_ZOOM_STEP;
}

function ZoomSlider({ crop, zoomTo, zoom, name }: { crop: SharedValue<AvatarCrop>; zoomTo: (zoom: number) => void; zoom: number; name: string }) {
  const width = useSharedValue(1);
  const set = (x: number) => {
    'worklet';
    zoomTo(zoomAt(x, width.get()));
  };
  const drag = usePanGesture({
    activeOffsetX: [-2, 2],
    failOffsetY: [-12, 12],
    onActivate: (e) => set(e.x),
    onUpdate: (e) => set(e.x),
  });
  const tap = useTapGesture({ onActivate: (e) => set(e.x) });
  const gesture = useCompetingGestures(drag, tap);
  const fill = useAnimatedStyle(() => ({ width: THUMB / 2 + ((crop.get().zoom - AVATAR_ZOOM_MIN) / ZOOM_RANGE) * (width.get() - THUMB) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: ((crop.get().zoom - AVATAR_ZOOM_MIN) / ZOOM_RANGE) * (width.get() - THUMB) }] }));
  return (
    <View>
      <View className="mb-1 flex-row items-center justify-between px-1">
        <Text className="text-footnote font-medium text-label-2">{imageCropLabels.zoom}</Text>
        <Text className="tabular text-footnote font-medium text-label">{zoomValueLabel(zoom)}</Text>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={cropZoomLabel(name)}
          accessibilityValue={{ min: AVATAR_ZOOM_MIN, max: AVATAR_ZOOM_MAX, now: zoom, text: zoomValueLabel(zoom) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => zoomTo(zoom + (e.nativeEvent.actionName === 'increment' ? AVATAR_ZOOM_STEP : -AVATAR_ZOOM_STEP))}
          onLayout={(e) => width.set(Math.max(1, e.nativeEvent.layout.width))}
          className="h-11 justify-center"
        >
          <View className="h-1.5 overflow-hidden rounded-full bg-fill-2">
            <Animated.View className="h-full rounded-full bg-accent" style={fill} />
          </View>
          <Animated.View className="absolute left-0 rounded-full border-hairline border-separator bg-accent" style={[{ width: THUMB, height: THUMB }, thumb]} />
        </View>
      </GestureDetector>
    </View>
  );
}

function CropBody({ uri, name, initial, saving, onSave }: { uri: string; name: string; initial: AvatarCrop; saving: boolean; onSave: (crop: AvatarCrop) => void }) {
  const { width } = useWindowDimensions();
  const frame = Math.min(FRAME_MAX, width - GUTTER - 2 * RING);
  const [start] = useState(() => normalizeAvatarCrop(initial));
  const crop = useSharedValue(start);
  const image = useSharedValue<AvatarImageSize | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [zoom, setZoom] = useState(start.zoom);

  useAnimatedReaction(
    () => Math.round(crop.get().zoom * 100),
    (now, before) => {
      if (now !== before) scheduleOnRN(setZoom, now / 100);
    },
  );

  const zoomTo = (next: number) => {
    'worklet';
    crop.set(avatarCropAfterZoom(crop.get(), next, { x: frame / 2, y: frame / 2 }, frame, image.get()));
  };

  const pan = usePanGesture({
    minDistance: 2,
    averageTouches: true,
    onUpdate: (e) => {
      crop.set(avatarCropAfterPan(crop.get(), { x: e.changeX, y: e.changeY }, frame, image.get()));
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      const from = crop.get();
      crop.set(avatarCropAfterZoom(from, from.zoom * e.scaleChange, { x: e.focalX, y: e.focalY }, frame, image.get()));
    },
  });
  const center = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: () => {
      crop.set(DEFAULT_AVATAR_SELECTION_CROP);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, center);

  const placed = useAnimatedStyle(() => {
    const at = avatarCropPlacement(crop.get(), frame, image.get());
    return { width: at.width, height: at.height, transform: [{ translateX: at.translateX }, { translateY: at.translateY }, { scale: at.scale }] };
  });

  return (
    <View className="gap-5 px-4 pb-5 pt-1">
      <View className="self-center rounded-full bg-accent-soft" style={{ padding: RING }}>
        <GestureDetector gesture={gesture}>
          <View collapsable={false} accessible accessibilityRole="image" accessibilityLabel={name} className="overflow-hidden rounded-full bg-fill-3" style={{ width: frame, height: frame }}>
            <Animated.View style={[{ position: 'absolute', left: 0, top: 0, opacity: loaded ? 1 : 0 }, placed]}>
              <Image
                source={uri}
                contentFit="cover"
                priority="high"
                onLoad={(e) => {
                  if (e.source.width > 0 && e.source.height > 0) image.set({ width: e.source.width, height: e.source.height });
                  setLoaded(true);
                }}
                style={{ width: '100%', height: '100%' }}
              />
            </Animated.View>
          </View>
        </GestureDetector>
      </View>
      <Text className="text-center text-subhead text-label-2">{name}</Text>
      <ZoomSlider crop={crop} zoomTo={zoomTo} zoom={zoom} name={name} />
      <ButtonRow className="gap-3">
        <Button grow={1} variant="gray" icon="rotate-ccw" title={imageCropLabels.center} onPress={() => crop.set(DEFAULT_AVATAR_SELECTION_CROP)} />
        <Button grow={1} title={profileLabels.avatarCropSave} loading={saving} onPress={() => onSave(normalizeAvatarCrop(crop.get()))} />
      </ButtonRow>
    </View>
  );
}

export function AvatarCropSheet({ open, uri, name, crop, saving, onClose, onSave }: { open: boolean; uri: string | null; name: string; crop: AvatarCrop; saving: boolean; onClose: () => void; onSave: (crop: AvatarCrop) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={profileLabels.avatarCropTitle} description={imageCropLabels.hint} scroll={false}>
      {open && uri ? <CropBody uri={uri} name={name} initial={crop} saving={saving} onSave={onSave} /> : null}
    </Sheet>
  );
}
