import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { avatarContentPosition, avatarNativeTransform, initials, normalizeAvatarCrop, type AvatarCrop } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { Text } from './base';
import { useCatalogSource } from './catalog-image';

export { hueOf, Poster, usePosterRadius } from './game-cover';

export function Avatar({ src, name, crop, size = 40 }: { src?: string | null; name?: string | null; crop?: AvatarCrop | null; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = imageUrl(src);
  const { source, fallBack } = useCatalogSource(url, size * (normalizeAvatarCrop(crop).zoom));
  const show = !!url && url !== failed;
  return (
    <View className="shrink-0 items-center justify-center overflow-hidden rounded-full bg-fill-2" style={{ width: size, height: size }}>
      {show ? (
        <Image source={source} recyclingKey={source} cachePolicy="memory-disk" accessibilityLabel={name || 'Avatar'} contentFit="cover" contentPosition={avatarContentPosition(crop)} onError={() => fallBack() || setFailed(url)} style={{ width: size, height: size, transform: avatarNativeTransform(crop, size) }} />
      ) : (
        <Text className="font-semibold text-label-2" style={{ fontSize: Math.max(10, size * 0.32) }}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}
