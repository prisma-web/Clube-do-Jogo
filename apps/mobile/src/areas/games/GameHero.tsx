import { useState } from 'react';
import { Linking, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IMAGE_FADE_MS, trailerLabels, YOUTUBE_PLACEHOLDER_MAX_WIDTH, youtubeThumbnailUrl, youtubeWatchUrl } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { useColor } from '@/theme';
import type { MenuItems } from '@/ui/overlayStore';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { useCatalogSource } from '@/ui/catalog-image';
import { TRAILER_BAR, type useTrailer } from './TrailerDock';
import { videoSize } from './trailer-geometry';

const UNDER_COVER = 64;
export const HERO_COVER_WIDTH = 104;

export function heroHeight(width: number, height: number, top: number) {
  return Math.min((width * 9) / 16, height * 0.44) + top;
}

export function OverMedia({ icon, label, onPress, menu }: { icon: IconName; label: string; onPress?: () => void; menu?: MenuItems }) {
  return (
    <Press label={label} onPress={onPress} menu={menu} menuOnTap={!!menu} className="size-9 items-center justify-center rounded-full bg-black/40">
      <Icon name={icon} size={icon === 'chevron-left' ? 20 : 18} strokeWidth={icon === 'chevron-left' ? 2.4 : 2} color="#ffffff" />
    </Press>
  );
}

export function GameHero({ title, cover, trailer }: { title: string; cover: string | null; trailer: ReturnType<typeof useTrailer> }) {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const bg = useColor('bg').slice(0, 7);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const { videoId: id, unavailable } = trailer;
  const thumbnail = id ? youtubeThumbnailUrl(id) : null;
  const shot = thumbnail && !failed.includes(thumbnail) ? thumbnail : null;
  const coverUrl = imageUrl(cover);
  const art = coverUrl && !failed.includes(coverUrl) ? coverUrl : null;
  const { source: artSource, fallBack } = useCatalogSource(art, HERO_COVER_WIDTH);
  const fail = (uri: string) => setFailed((list) => (list.includes(uri) ? list : [...list, uri]));
  const h = heroHeight(width, height, top);
  const shotWidth = Math.max(width, (h * 16) / 9);
  const hue = [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);

  if (trailer.playing)
    return (
      <View style={{ height: top + TRAILER_BAR + videoSize(width).height + UNDER_COVER }}>
        <View className="bg-black" style={{ height: top + TRAILER_BAR + videoSize(width).height }}>
          <View className="absolute inset-x-0 items-center" style={{ top: top + 12 }}>
            <Press label={trailerLabels.close} onPress={trailer.stop} className="h-9 flex-row items-center gap-1.5 rounded-full bg-white/20 pl-3 pr-3.5">
              <Icon name="x" size={16} color="#ffffff" />
              <Text className="text-subhead font-medium" style={{ color: '#ffffff' }}>
                {trailerLabels.close}
              </Text>
            </Press>
          </View>
        </View>
      </View>
    );

  return (
    <View style={{ height: h }} className="overflow-hidden">
      {art ? (
        <Image source={artSource} accessible={false} cachePolicy="memory-disk" contentFit="cover" contentPosition={{ top: '28%', left: '50%' }} blurRadius={5} priority="high" onError={() => fallBack() || fail(art)} style={{ position: 'absolute', inset: 0, transform: [{ scale: 1.08 }] }} />
      ) : (
        <View style={{ position: 'absolute', inset: 0, experimental_backgroundImage: `linear-gradient(160deg, hsl(${hue}, 35%, 26%), hsl(${hue}, 20%, 10%))` }} />
      )}
      {art ? <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.38)' }} /> : null}
      {shot ? (
        <Image
          source={shot}
          accessible={false}
          cachePolicy="memory-disk"
          contentFit="cover"
          contentPosition="center"
          priority="high"
          transition={IMAGE_FADE_MS}
          onLoad={(e) => e.source.width <= YOUTUBE_PLACEHOLDER_MAX_WIDTH && fail(shot)}
          onError={() => fail(shot)}
          style={{ position: 'absolute', top: 0, bottom: 0, left: (width - shotWidth) / 2, width: shotWidth }}
        />
      ) : null}
      <View style={{ position: 'absolute', inset: 0, experimental_backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.35), rgba(0,0,0,0) 40%, ${bg}00 55%, ${bg})` }} />
      {id && !unavailable ? (
        <View className="absolute inset-x-0 items-center" style={{ top: top + (h - top) * 0.46 - 22 }}>
          <Press label={trailerLabels.title(title)} onPress={trailer.play} className="h-11 flex-row items-center gap-2 rounded-full bg-black/45 pl-4 pr-5">
            <Icon name="play" size={16} fill color="#ffffff" />
            <Text className="text-body font-semibold" style={{ color: '#ffffff' }}>
              {trailerLabels.play}
            </Text>
          </Press>
        </View>
      ) : null}
      {id && unavailable ? (
        <View accessibilityRole="alert" className="absolute inset-x-4 items-center" style={{ top: top + (h - top) * 0.46 - 30 }}>
          <View className="items-center gap-1 rounded-card bg-black/55 px-4 py-2.5">
            <Text className="text-subhead font-semibold" style={{ color: '#ffffff' }}>
              {trailerLabels.unavailable}
            </Text>
            <Press feedback="none" label={trailerLabels.openYoutube} onPress={() => void Linking.openURL(youtubeWatchUrl(id)).catch(() => undefined)} className="flex-row items-center gap-1 py-1">
              <Text className="text-subhead font-medium underline" style={{ color: '#ffffff' }}>
                {trailerLabels.openYoutube}
              </Text>
              <Icon name="external-link" size={14} color="#ffffff" />
            </Press>
          </View>
        </View>
      ) : null}
    </View>
  );
}
