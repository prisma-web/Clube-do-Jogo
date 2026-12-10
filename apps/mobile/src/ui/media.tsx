import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { avatarContentPosition, avatarNativeTransform, initials, openGameLabel, type AvatarCrop } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { useRadius } from '@/theme';
import { Press, Text } from './base';

export function hueOf(title: string) {
  return [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
}

export function usePosterRadius() {
  return Math.max(0, useRadius('card') - 4);
}

export function Poster({ src, title, thumb, width, ratio = 3 / 4, radius: forced, className = '', onPress, priority }: { src?: string | null; title: string; thumb?: boolean; width?: number; ratio?: number; radius?: number; className?: string; onPress?: () => void; priority?: boolean }) {
  const standard = usePosterRadius();
  const cover = imageUrl(src);
  const [failed, setFailed] = useState<string | null>(null);
  const show = cover && cover !== failed;
  const radius = forced ?? (thumb ? 8 : standard);
  const frame = (
    <View
      accessibilityRole="image"
      accessibilityLabel={show ? `Capa de ${title}` : `Capa de ${title} indisponível`}
      className={`shrink-0 items-center justify-center overflow-hidden border-hairline border-separator bg-fill-3 ${className}`}
      style={{ borderRadius: radius, width, aspectRatio: ratio }}
    >
      {show ? (
        <Image source={cover} recyclingKey={cover} contentFit="cover" transition={120} priority={priority ? 'high' : 'normal'} onError={() => setFailed(cover)} style={{ width: '100%', height: '100%', backgroundColor: `hsl(${hueOf(title)} 24% 30%)` }} />
      ) : thumb ? (
        <Text className="text-headline text-label-3">{title.trim().charAt(0).toUpperCase()}</Text>
      ) : (
        <Text numberOfLines={4} className="px-3 text-center text-subhead font-medium text-label-2">
          {title}
        </Text>
      )}
    </View>
  );
  if (!onPress) return frame;
  return (
    <Press label={openGameLabel(title)} onPress={onPress} feedback="scale">
      {frame}
    </Press>
  );
}

export function Avatar({ src, name, crop, size = 40 }: { src?: string | null; name?: string | null; crop?: AvatarCrop | null; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = imageUrl(src);
  const show = !!url && url !== failed;
  return (
    <View className="shrink-0 items-center justify-center overflow-hidden rounded-full bg-fill-2" style={{ width: size, height: size }}>
      {show ? (
        <Image source={url} accessibilityLabel={name || 'Avatar'} contentFit="cover" contentPosition={avatarContentPosition(crop)} onError={() => setFailed(url)} style={{ width: size, height: size, transform: avatarNativeTransform(crop, size) }} />
      ) : (
        <Text className="font-semibold text-label-2" style={{ fontSize: Math.max(10, size * 0.32) }}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}
