import { useRef, useState } from 'react';
import { DEFAULT_AVATAR_SELECTION_CROP, imageAvatarLabels, imageAvatarUrl, normalizeAvatarCrop, sameAvatarUrl, userErrorMessage, type AvatarCrop } from '@clube-do-jogo/domain';
import { useAppInternal } from '@/boot/app-provider';
import { AvatarCropSheet } from '@/components/AvatarCropSheet';
import { getMobileSiteUrl, imageUrl } from '@/platform';
import { haptic } from '@/ui/base';
import { toast } from '@/ui/overlayStore';

type Target = { url: string; avatarUrl: string; name: string; done: string; crop: AvatarCrop };

export function useImageAvatar() {
  const { userId, isDemo, profile, dataClient, showSavedProfile } = useAppInternal();
  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const avatarOf = (url: string) => imageAvatarUrl(url, getMobileSiteUrl());
  const isCurrent = (url: string) => sameAvatarUrl(profile?.avatar_url, avatarOf(url));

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
    <AvatarCropSheet
      open={open}
      uri={target ? imageUrl(target.url) : null}
      name={target?.name ?? ''}
      crop={target?.crop ?? DEFAULT_AVATAR_SELECTION_CROP}
      saving={saving}
      onClose={() => !saving && setOpen(false)}
      onSave={(crop) => void save(crop)}
    />
  );

  return { enabled: !!userId, isCurrent, choose, sheet };
}
