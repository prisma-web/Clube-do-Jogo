import { useState, type ReactNode } from 'react';
import { Linking, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { trailerLabels, YOUTUBE_PLACEHOLDER_MAX_WIDTH, youtubeThumbnailUrl, youtubeVideoId, youtubeWatchUrl } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { useColor } from '@/theme';
import type { MenuItems } from '@/ui/overlayStore';
import { Icon, Press, Text, type IconName } from '@/ui/base';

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

export function GameHero({ title, cover, trailer, leading, trailing }: { title: string; cover: string | null; trailer: string | null | undefined; leading: ReactNode; trailing: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const bg = useColor('bg').slice(0, 7);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const id = youtubeVideoId(trailer);
  const thumbnail = id ? youtubeThumbnailUrl(id) : null;
  const shot = thumbnail && !failed.includes(thumbnail) ? thumbnail : null;
  const coverUrl = imageUrl(cover);
  const art = coverUrl && !failed.includes(coverUrl) ? coverUrl : null;
  const source = shot ?? art;
  const fail = (uri: string) => setFailed((list) => (list.includes(uri) ? list : [...list, uri]));
  const h = heroHeight(width, height, top);
  const shotWidth = Math.max(width, (h * 16) / 9);
  const hue = [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);

  const play = () => {
    if (!id) return;
    void Linking.openURL(youtubeWatchUrl(id)).catch(() => setUnavailable(true));
  };

  return (
    <View style={{ height: h }} className="overflow-hidden">
      {source ? (
        <Image
          source={source}
          accessible={false}
          contentFit="cover"
          contentPosition={source === shot ? 'center' : { top: '28%', left: '50%' }}
          blurRadius={source === shot ? 0 : 5}
          priority="high"
          onLoad={(e) => source === shot && e.source.width <= YOUTUBE_PLACEHOLDER_MAX_WIDTH && fail(source)}
          onError={() => fail(source)}
          style={source === shot ? { position: 'absolute', top: 0, bottom: 0, left: (width - shotWidth) / 2, width: shotWidth } : { position: 'absolute', inset: 0, transform: [{ scale: 1.08 }] }}
        />
      ) : (
        <View style={{ position: 'absolute', inset: 0, experimental_backgroundImage: `linear-gradient(160deg, hsl(${hue}, 35%, 26%), hsl(${hue}, 20%, 10%))` }} />
      )}
      {source && source !== shot ? <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.38)' }} /> : null}
      <View style={{ position: 'absolute', inset: 0, experimental_backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.35), rgba(0,0,0,0) 40%, ${bg}00 55%, ${bg})` }} />
      <View className="absolute inset-x-0 flex-row items-start justify-between gap-2 p-3" style={{ top }}>
        {leading}
        {trailing}
      </View>
      {id && !unavailable ? (
        <View className="absolute inset-x-0 items-center" style={{ top: top + (h - top) * 0.46 - 22 }}>
          <Press label={trailerLabels.title(title)} onPress={play} className="h-11 flex-row items-center gap-2 rounded-full bg-black/45 pl-4 pr-5">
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
