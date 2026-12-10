import { useState, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  AVATAR_ZOOM_MAX,
  AVATAR_ZOOM_MIN,
  AVATAR_ZOOM_STEP,
  avatarCropAfterPan,
  avatarCropAfterZoom,
  avatarCropPlacement,
  cropFrameSize,
  DEFAULT_AVATAR_SELECTION_CROP,
  imageAvatarLabels,
  normalizeAvatarCrop,
  zoomValueLabel,
  type AvatarCrop,
  type AvatarImageSize,
} from '@clube-do-jogo/domain';
import { REM } from '@/theme';
import { Text } from '@/ui/base';
import { Button, ButtonRow } from '@/ui/button';
import { Sheet } from '@/ui/sheet';
import { Slider } from '@/ui/slider';

const GUTTER = 2 * REM;
const RING = 0.25 * REM;
const AVATAR_FRAME_MAX = 16 * REM;

export interface ImageCropEditorProps {
  uri: string;
  name: string;
  shape: 'round' | 'rect';
  aspect: number;
  maxWidth?: number;
  caption?: string;
  overlay?: ReactNode;
  initial: AvatarCrop;
  centered: AvatarCrop;
  saveTitle: string;
  saving: boolean;
  onSave: (crop: AvatarCrop, image: AvatarImageSize | null) => void;
}

export function ImageCropEditor({ uri, name, shape, aspect, maxWidth, caption, overlay, initial, centered, saveTitle, saving, onSave }: ImageCropEditorProps) {
  const round = shape === 'round';
  const { width } = useWindowDimensions();
  const frame = cropFrameSize(width - GUTTER - (round ? 2 * RING : 0), aspect, maxWidth);
  const [start] = useState(() => normalizeAvatarCrop(initial));
  const crop = useSharedValue(start);
  const image = useSharedValue<AvatarImageSize | null>(null);
  const zoomShared = useDerivedValue(() => crop.get().zoom);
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
    crop.set(avatarCropAfterZoom(crop.get(), next, { x: frame.width / 2, y: frame.height / 2 }, frame, image.get()));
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
  const recenter = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: () => {
      crop.set(centered);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, recenter);

  const placed = useAnimatedStyle(() => {
    const at = avatarCropPlacement(crop.get(), frame, image.get());
    return { width: at.width, height: at.height, transform: [{ translateX: at.translateX }, { translateY: at.translateY }, { scale: at.scale }] };
  });

  const box = (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        accessible
        accessibilityRole="image"
        accessibilityLabel={imageAvatarLabels.frameOf(name)}
        className={`overflow-hidden bg-fill-3 ${round ? 'rounded-full' : 'rounded-card'}`}
        style={{ width: frame.width, height: frame.height }}
      >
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
        {overlay ? (
          <View pointerEvents="none" className="absolute inset-0">
            {overlay}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );

  return (
    <View className="gap-5">
      {round ? (
        <View className="self-center rounded-full bg-accent-soft" style={{ padding: RING }}>
          {box}
        </View>
      ) : (
        <View className="self-center">{box}</View>
      )}
      {caption ? (
        <Text numberOfLines={1} className="text-center text-subhead text-label-2">
          {caption}
        </Text>
      ) : null}
      <View>
        <View className="mb-1 flex-row items-center justify-between px-1">
          <Text className="text-footnote font-medium text-label-2">{imageAvatarLabels.zoom}</Text>
          <Text className="tabular text-footnote font-medium text-label">{zoomValueLabel(zoom)}</Text>
        </View>
        <Slider min={AVATAR_ZOOM_MIN} max={AVATAR_ZOOM_MAX} step={AVATAR_ZOOM_STEP} value={zoomShared} onChange={zoomTo} label={imageAvatarLabels.zoomOf(name)} format={zoomValueLabel} />
      </View>
      <ButtonRow className="gap-3">
        <Button grow={1} variant="gray" icon="rotate-ccw" title={imageAvatarLabels.center} onPress={() => crop.set(centered)} />
        <Button grow={1} title={saveTitle} loading={saving} onPress={() => onSave(normalizeAvatarCrop(crop.get()), image.get())} />
      </ButtonRow>
    </View>
  );
}

export function ImageCropSheet({ open, title, onClose, uri, ...editor }: Omit<ImageCropEditorProps, 'uri'> & { open: boolean; title: string; uri: string | null; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title} description={imageAvatarLabels.hint} scroll={false}>
      {open && uri ? (
        <View className="px-4 pb-5 pt-1">
          <ImageCropEditor uri={uri} {...editor} />
        </View>
      ) : null}
    </Sheet>
  );
}

export function AvatarCropSheet({ open, uri, name, crop, saving, onClose, onSave }: { open: boolean; uri: string | null; name: string; crop: AvatarCrop; saving: boolean; onClose: () => void; onSave: (crop: AvatarCrop) => void }) {
  return (
    <ImageCropSheet
      open={open}
      title={imageAvatarLabels.editorTitle}
      uri={uri}
      name={name}
      caption={name}
      shape="round"
      aspect={1}
      maxWidth={AVATAR_FRAME_MAX}
      initial={crop}
      centered={DEFAULT_AVATAR_SELECTION_CROP}
      saveTitle={imageAvatarLabels.save}
      saving={saving}
      onClose={onClose}
      onSave={(next) => onSave(next)}
    />
  );
}
