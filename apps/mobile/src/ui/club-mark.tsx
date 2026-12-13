import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { imageUrl } from '@/platform/config';
import Svg, { Circle, Rect } from 'react-native-svg';
import { avatarContentPosition, avatarNativeTransform, clubArt, initials, type AvatarCrop, type ClubArtSource } from '@clube-do-jogo/domain';
import { Text } from './base';

interface ArtColors {
  sky: string;
  floor: string;
  accent: string;
}

export const clubArtColors: readonly ArtColors[] = [
  { sky: '#12304a', floor: '#0b2033', accent: '#f29e2e' },
  { sky: '#0f6e66', floor: '#0c625b', accent: '#f2efe6' },
  { sky: '#c2501d', floor: '#d76a33', accent: '#fbf4ea' },
  { sky: '#5aa7d8', floor: '#3f9c4a', accent: '#e5484d' },
  { sky: '#2f6b3a', floor: '#3a7a45', accent: '#f2c230' },
  { sky: '#0e1d33', floor: '#0e1d33', accent: '#e3a23b' },
  { sky: '#d1842c', floor: '#c5782a', accent: '#f6ead2' },
  { sky: '#f2c230', floor: '#1c1c1e', accent: '#d93a2f' },
  { sky: '#f1e6d0', floor: '#17a398', accent: '#e4572e' },
  { sky: '#0f5a5e', floor: '#0c4c50', accent: '#f4c544' },
];

export interface ClubPhoto {
  url: string;
  crop: AvatarCrop | null;
}

function Artwork({ art }: { art: number }) {
  const colors = clubArtColors[art] ?? clubArtColors[0];
  return (
    <Svg width="100%" height="100%" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Rect width="320" height="180" fill={colors.sky} />
      <Rect y="104" width="320" height="76" fill={colors.floor} />
      <Circle cx="160" cy="92" r="40" fill={colors.accent} />
    </Svg>
  );
}

export function ClubMark({ club, picture, size = 36, className = '' }: { club: { name: string } & Partial<ClubArtSource>; picture?: ClubPhoto | null; size?: number; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const radius = size * 0.3;
  const fontSize = Math.max(10, size * 0.36);
  if (!club.id)
    return (
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={`shrink-0 items-center justify-center bg-accent ${className}`} style={{ width: size, height: size, borderRadius: radius }}>
        <Text className="font-bold text-accent-fg" style={{ fontSize }}>
          {initials(club.name)}
        </Text>
      </View>
    );
  const photoUrl = imageUrl(picture?.url);
  const photo = picture && photoUrl && photoUrl !== failed ? { ...picture, url: photoUrl } : null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      collapsable={false}
      className={`shrink-0 items-center justify-center overflow-hidden bg-fill-3 ${className}`}
      style={{ width: size, height: size, borderRadius: radius }}
    >
      {photo ? (
        <Image source={photo.url} cachePolicy="memory-disk" contentFit="cover" contentPosition={avatarContentPosition(photo.crop)} onError={() => setFailed(photo.url)} style={{ width: size, height: size, transform: avatarNativeTransform(photo.crop, size) }} />
      ) : (
        <>
          <Artwork art={clubArt({ id: club.id, art: club.art })} />
          <View className="absolute inset-0" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} />
          <Text className="font-bold text-white" style={{ fontSize, textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}>
            {initials(club.name)}
          </Text>
        </>
      )}
      <View pointerEvents="none" className="absolute inset-0 border-hairline border-separator" style={{ borderRadius: radius }} />
    </View>
  );
}
