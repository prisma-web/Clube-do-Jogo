import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import {
  AVATAR_ZOOM_STEP,
  avatarCropAfterPan,
  avatarPreviewOffset,
  imageAvatarLabels,
  normalizeAvatarCrop,
  type AvatarCrop,
  type AvatarImageSize,
  type FrameSize,
} from '@clube-do-jogo/domain';
import { haptic, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';

const BORDER = 4;

export function ImageCropEditor({
  source,
  name,
  initial,
  centered,
  frame,
  round,
  saveTitle,
  saving,
  onSave,
}: {
  source: string;
  name: string;
  initial: AvatarCrop;
  centered: AvatarCrop;
  frame: FrameSize;
  round: boolean;
  saveTitle: string;
  saving: boolean;
  onSave: (crop: AvatarCrop, image: AvatarImageSize | null) => void;
}) {
  const [crop, setCrop] = useState(initial);
  const [size, setSize] = useState<AvatarImageSize | null>(null);
  const panStart = useRef(crop);
  const pinchStart = useRef(crop.zoom);
  const offset = avatarPreviewOffset(frame, size, crop);

  const pan = usePanGesture({
    runOnJS: true,
    onBegin: () => {
      panStart.current = crop;
    },
    onUpdate: (event) => setCrop((current) => avatarCropAfterPan({ ...panStart.current, zoom: current.zoom }, { x: event.translationX, y: event.translationY }, frame, size)),
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onBegin: () => {
      pinchStart.current = crop.zoom;
    },
    onUpdate: (event) => setCrop((current) => normalizeAvatarCrop({ ...current, zoom: pinchStart.current * event.scale })),
  });
  const gesture = useSimultaneousGestures(pan, pinch);
  const zoomBy = (delta: number) => {
    haptic.tick();
    setCrop((current) => normalizeAvatarCrop({ ...current, zoom: current.zoom + delta }));
  };

  return (
    <View className="gap-5">
      <GestureDetector gesture={gesture}>
        <View
          accessible={false}
          className={`items-center justify-center self-center overflow-hidden border-accent-soft bg-fill-3 ${round ? 'rounded-full' : 'rounded-card'}`}
          style={{ width: frame.width + BORDER * 2, height: frame.height + BORDER * 2, borderWidth: BORDER }}
        >
          <Image
            source={source}
            accessibilityLabel={name}
            contentFit="cover"
            onLoad={(event) => setSize({ width: event.source.width, height: event.source.height })}
            style={{ position: 'absolute', inset: 0, transform: [{ translateX: offset.x }, { translateY: offset.y }, { scale: crop.zoom }] }}
          />
        </View>
      </GestureDetector>
      <Text numberOfLines={1} className="text-center text-subhead text-label-2">
        {name}
      </Text>
      <View className="flex-row items-center justify-between px-1">
        <Text className="text-footnote font-medium text-label-2">{imageAvatarLabels.zoom}</Text>
        <View className="flex-row items-center gap-3">
          <IconButton icon="minus" size="sm" label={imageAvatarLabels.zoomOut} onPress={() => zoomBy(-AVATAR_ZOOM_STEP)} />
          <Text className="tabular min-w-12 text-center text-subhead">{`${crop.zoom.toFixed(2)}x`}</Text>
          <IconButton icon="plus" size="sm" label={imageAvatarLabels.zoomIn} onPress={() => zoomBy(AVATAR_ZOOM_STEP)} />
        </View>
      </View>
      <View className="flex-row gap-3">
        <Button grow={1} variant="gray" icon="rotate-ccw" title={imageAvatarLabels.center} onPress={() => setCrop(centered)} />
        <Button grow={1} loading={saving} title={saveTitle} onPress={() => onSave(crop, size)} />
      </View>
    </View>
  );
}
