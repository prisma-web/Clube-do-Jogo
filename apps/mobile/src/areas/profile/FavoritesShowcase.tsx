import { View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { DiaryGame } from '@clube-do-jogo/data';
import { FAVORITE_FAN_MAX, FAVORITE_SLOTS, favoriteFan, favoriteFanOffset, favoriteHandOffset, openGameLabel, profileLabels } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { REM } from '@/theme';
import { Press, Text } from '@/ui/base';
import { Skeleton } from '@/ui/feedback';
import { Poster, usePosterRadius } from '@/ui/media';
import { gamePath } from './parts';
import { bounded } from '@/ui/bounded';

const GAP = 0.75 * REM;
const OVERLAP = 0.875 * REM;
const DEPTH = '0px 16px 30px -12px rgba(0,0,0,0.6), 0px 2px 6px rgba(0,0,0,0.22)';
const DEPTH_ROOM = 36;
const ARCH_ROOM = 16;
const CARD: Record<number, [number, number]> = { 1: [0.36, 10], 2: [0.34, 9.5], 3: [0.325, 8.75] };
const FAVORITES_SHOWN_MAX = 500;

function useCardWidth(count: number) {
  const { width, height } = useWindowDimensions();
  const [share, max] = CARD[Math.min(count, FAVORITE_FAN_MAX)] ?? CARD[3];
  return Math.min(width * share, height * 0.17, max * REM);
}

function fan(index: number, count: number) {
  const pose = favoriteFan(favoriteFanOffset(index, count), count);
  return [{ translateY: pose.drop }, { rotate: `${pose.tilt}deg` }];
}

function Card({ game, width, titled }: { game: DiaryGame; width: number; titled: boolean }) {
  const radius = usePosterRadius();
  return (
    <Press label={game.title} accessibilityHint={openGameLabel(game.title)} onPress={() => go(gamePath(game.id))} style={{ width }}>
      <View style={{ borderRadius: radius, boxShadow: DEPTH }}>
        <Poster src={game.image_url} title={game.title} radius={radius} className="border-white/10" />
      </View>
      {titled ? (
        <View className="mt-2 items-center">
          <Text numberOfLines={2} className="text-center text-footnote font-medium leading-tight text-label">
            {game.title}
          </Text>
          {game.release_year ? <Text className="tabular mt-0.5 text-caption text-label-2">{game.release_year}</Text> : null}
        </View>
      ) : null}
    </Press>
  );
}

function HandCard({ game, index, width, start, scroll, screen }: { game: DiaryGame; index: number; width: number; start: number; scroll: SharedValue<number>; screen: number }) {
  const step = width - OVERLAP;
  const center = start + index * step + width / 2;
  const posed = useAnimatedStyle(() => {
    const pose = favoriteFan(favoriteHandOffset(center, scroll.get(), screen, step), 2);
    return { transform: [{ translateY: pose.drop }, { rotate: `${pose.tilt}deg` }] };
  });
  return (
    <Animated.View style={[{ marginLeft: index ? -OVERLAP : 0, zIndex: index, transformOrigin: 'bottom' }, posed]}>
      <Card game={game} width={width} titled={false} />
    </Animated.View>
  );
}

function Hand({ games, width }: { games: readonly DiaryGame[]; width: number }) {
  const screen = useWindowDimensions().width;
  const scroll = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scroll.set(event.contentOffset.x);
  });
  const row = games.length * width - (games.length - 1) * OVERLAP;
  const start = 16 + Math.max(0, (screen - 32 - row) / 2);
  return (
    <View accessibilityLabel={profileLabels.favorites}>
      <Animated.ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ marginHorizontal: -16, marginBottom: 16 - DEPTH_ROOM }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: DEPTH_ROOM + ARCH_ROOM, minWidth: screen, justifyContent: 'center' }}
      >
        {bounded(games, FAVORITES_SHOWN_MAX).map((game, index) => (
          <HandCard key={game.id} game={game} index={index} width={width} start={start} scroll={scroll} screen={screen} />
        ))}
      </Animated.ScrollView>
    </View>
  );
}

export function FavoritesShowcase({ games }: { games: readonly DiaryGame[] }) {
  const count = games.length;
  const width = useCardWidth(count);
  const screen = useWindowDimensions().width;
  if (!count) return null;
  if (count > FAVORITE_FAN_MAX) return <Hand games={games} width={width} />;
  const room = screen - 32;
  const gap = count > 1 ? Math.min(GAP, (room - count * width) / (count - 1)) : 0;
  return (
    <View accessibilityLabel={profileLabels.favorites} className="flex-row justify-center pb-2 pt-1">
      {bounded(games, FAVORITE_SLOTS).map((game, index) => (
        <View key={game.id} style={{ marginLeft: index ? gap : 0, transform: fan(index, count), transformOrigin: 'bottom' }}>
          <Card game={game} width={width} titled={count <= 2} />
        </View>
      ))}
    </View>
  );
}

export function FavoritesShowcaseSkeleton() {
  const width = useCardWidth(3);
  const radius = usePosterRadius();
  return (
    <View accessibilityLabel={profileLabels.loadingFavorites} className="flex-row justify-center pb-2 pt-1">
      {[0, 1, 2].map((index) => (
        <View key={index} style={{ width, marginLeft: index ? GAP : 0, transform: fan(index, 3), transformOrigin: 'bottom' }}>
          <Skeleton className="aspect-[3/4] w-full" style={{ borderRadius: radius }} />
        </View>
      ))}
    </View>
  );
}
