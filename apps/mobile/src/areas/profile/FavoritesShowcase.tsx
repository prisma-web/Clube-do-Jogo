import { ScrollView, View, useWindowDimensions } from 'react-native';
import type { DiaryGame } from '@clube-do-jogo/data';
import { FAVORITE_SLOTS, openGameLabel, profileLabels } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { REM } from '@/theme';
import { Press, Text } from '@/ui/base';
import { Skeleton } from '@/ui/feedback';
import { Poster, usePosterRadius } from '@/ui/media';
import { gamePath } from './parts';
import { bounded } from '@/ui/bounded';

const FAN_MAX = 3;
const GAP = 0.75 * REM;
const DEPTH = '0px 16px 30px -12px rgba(0,0,0,0.6), 0px 2px 6px rgba(0,0,0,0.22)';
const DEPTH_ROOM = 36;
const CARD: Record<number, [number, number]> = { 1: [0.36, 10], 2: [0.34, 9.5], 3: [0.325, 8.75] };

function useCardWidth(count: number) {
  const { width, height } = useWindowDimensions();
  const [share, max] = CARD[Math.min(count, FAN_MAX)] ?? CARD[3];
  return Math.min(width * share, height * 0.17, max * REM);
}

function fan(index: number, count: number) {
  const offset = index - (count - 1) / 2;
  const tilt = count === 1 ? -2 : offset * 3;
  return [{ translateY: offset * offset * 4 }, { rotate: `${tilt}deg` }];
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

export function FavoritesShowcase({ games }: { games: readonly DiaryGame[] }) {
  const count = games.length;
  const width = useCardWidth(count);
  const screen = useWindowDimensions().width;
  if (!count) return null;
  if (count > FAN_MAX)
    return (
      <View accessibilityLabel={profileLabels.favorites}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginBottom: 16 - DEPTH_ROOM }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: DEPTH_ROOM, minWidth: screen, justifyContent: 'center' }}>
          {bounded(games, FAVORITE_SLOTS).map((game, index) => (
            <View key={game.id} style={{ marginLeft: index ? -0.875 * REM : 0, zIndex: index }}>
              <Card game={game} width={width} titled={false} />
            </View>
          ))}
        </ScrollView>
      </View>
    );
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
