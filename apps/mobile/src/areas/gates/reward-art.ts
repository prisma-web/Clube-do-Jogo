import { useEffect, useState } from 'react';
import { Image, type ImageRef } from 'expo-image';
import type { RewardGrant } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';

const WAIT_MS = 8000;

export interface RewardArt {
  grantId: string;
  image: ImageRef | null;
}

export function useRewardArt(grant: RewardGrant | null): RewardArt | null {
  const grantId = grant?.id ?? null;
  const source = imageUrl(grant?.reward.image_url);
  const [art, setArt] = useState<RewardArt | null>(null);
  useEffect(() => {
    if (!grantId || !source) return;
    let waiting = true;
    const done = (image: ImageRef | null) => {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timer);
      setArt({ grantId, image });
    };
    const timer = setTimeout(() => done(null), WAIT_MS);
    Image.loadAsync(source).then(done, () => done(null));
    return () => {
      waiting = false;
      clearTimeout(timer);
    };
  }, [grantId, source]);
  if (!grantId) return null;
  if (!source) return { grantId, image: null };
  return art?.grantId === grantId ? art : null;
}
