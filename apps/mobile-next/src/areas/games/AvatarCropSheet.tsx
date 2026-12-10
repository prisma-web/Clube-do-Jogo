import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import {
  AVATAR_ZOOM_STEP,
  avatarCropAfterPan,
  avatarPreviewOffset,
  DEFAULT_AVATAR_SELECTION_CROP,
  imageAvatarLabels,
  imageAvatarUrl,
  normalizeAvatarCrop,
  userErrorMessage,
  type AvatarCrop,
  type AvatarImageSize,
} from '@clube-do-jogo/domain';
import { useAppInternal } from '@/boot/app-provider';
import { getMobileSiteUrl } from '@/platform';
import { haptic, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { toast } from '@/ui/overlayStore';
import { Sheet } from '@/ui/sheet';

const PREVIEW = 240;
const BORDER = 4;
const FRAME = PREVIEW - BORDER * 2;

type Target = { url: string; avatarUrl: string; name: string; done: string; crop: AvatarCrop };

function CropEditor({ target, saving, onSave }: { target: Target; saving: boolean; onSave: (crop: AvatarCrop) => void }) {
  const [crop, setCrop] = useState(target.crop);
  const [size, setSize] = useState<AvatarImageSize | null>(null);
  const panStart = useRef(crop);
  const pinchStart = useRef(crop.zoom);
  const offset = avatarPreviewOffset(FRAME, size, crop);

  const pan = usePanGesture({
    runOnJS: true,
    onBegin: () => {
      panStart.current = crop;
    },
    onUpdate: (event) => setCrop((current) => avatarCropAfterPan({ ...panStart.current, zoom: current.zoom }, { x: event.translationX, y: event.translationY }, FRAME, size)),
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
        <View accessible={false} className="items-center justify-center self-center overflow-hidden rounded-full border-accent-soft bg-fill-3" style={{ width: PREVIEW, height: PREVIEW, borderWidth: BORDER }}>
          <Image
            source={target.url}
            accessibilityLabel={target.name}
            contentFit="cover"
            onLoad={(event) => setSize({ width: event.source.width, height: event.source.height })}
            style={{ position: 'absolute', inset: 0, transform: [{ translateX: offset.x }, { translateY: offset.y }, { scale: crop.zoom }] }}
          />
        </View>
      </GestureDetector>
      <Text numberOfLines={1} className="text-center text-subhead text-label-2">
        {target.name}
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
        <Button grow={1} variant="gray" icon="rotate-ccw" title={imageAvatarLabels.center} onPress={() => setCrop(DEFAULT_AVATAR_SELECTION_CROP)} />
        <Button grow={1} loading={saving} title={imageAvatarLabels.save} onPress={() => onSave(crop)} />
      </View>
    </View>
  );
}

export function useImageAvatar() {
  const { userId, isDemo, profile, dataClient, showSavedProfile } = useAppInternal();
  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const avatarOf = (url: string) => imageAvatarUrl(url, getMobileSiteUrl());
  const isCurrent = (url: string) => !!profile?.avatar_url && profile.avatar_url === avatarOf(url);

  const choose = (url: string, name: string, done: string) => {
    const avatarUrl = avatarOf(url);
    if (!avatarUrl) {
      toast({ message: imageAvatarLabels.unavailable });
      return;
    }
    setTarget({ url, avatarUrl, name, done, crop: isCurrent(url) ? normalizeAvatarCrop(profile?.avatar_crop) : DEFAULT_AVATAR_SELECTION_CROP });
    setOpen(true);
  };

  const save = async (crop: AvatarCrop) => {
    if (!target || !userId || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const saved = await dataClient.updateProfile({ userId, isDemo, patch: { avatar_url: target.avatarUrl, avatar_crop: normalizeAvatarCrop(crop) } });
      showSavedProfile(saved);
      haptic.done();
      setOpen(false);
      toast({ message: target.done });
    } catch (error) {
      toast({ message: userErrorMessage(error), tone: 'error' });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const sheet = (
    <Sheet open={open} onClose={() => !saving && setOpen(false)} onClosed={() => setTarget(null)} title={imageAvatarLabels.editorTitle}>
      {target ? <CropEditor key={target.url} target={target} saving={saving} onSave={(crop) => void save(crop)} /> : null}
    </Sheet>
  );

  return { enabled: !!userId, isCurrent, choose, sheet };
}
