import { useMemo, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import {
  backdropIntensity,
  backdropTone,
  type AvatarCrop,
} from '@clube-do-jogo/domain';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { radii, spacing, themedStyles } from '@/theme';
import { ProfileIdentity } from './ProfileIdentity';
import { VitrineBand, framingMap, useVitrineData, type VitrineGame } from './VitrineBand';

const FAN_MAX = 5;

export function ProfileVitrine({ userId, name, bio, avatarUrl, avatarCrop, height, action }: {
  userId: string;
  name: string | null | undefined;
  bio?: string | null;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
  height: number;
  action?: ReactNode;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { hand, settled, games: cover, showcase } = useVitrineData(userId);
  const games = useMemo(() => (settled ? cover : []), [cover, settled]);
  const framing = useMemo(() => framingMap(games, showcase?.framing), [games, showcase?.framing]);

  return (
    <View style={(!settled || hand.length > 0) && { minHeight: height }}>
      <View style={styles.backdrop} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <VitrineBand
          seed={userId}
          games={games}
          framing={framing}
          tone={backdropTone(showcase?.tone)}
          intensity={backdropIntensity(showcase?.intensity)}
          width={width}
          blank={settled}
        />
      </View>
      <View style={styles.identity}>
        <ProfileIdentity name={name} avatarUrl={avatarUrl} avatarCrop={avatarCrop} />
        {bio ? <Text style={styles.bio}>{bio}</Text> : null}
        {action}
      </View>
      {settled && hand.length ? (
        <View style={styles.favorites}>
          {hand.length > FAN_MAX ? <ScrollingHand games={hand} /> : <FavoritesHand games={hand} />}
        </View>
      ) : null}
    </View>
  );
}

function HandCard({ game, style }: { game: VitrineGame; style: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  const router = useRouter();
  const url = gameCoverUrl(game.image_url);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } })}
      accessibilityRole="button"
      accessibilityLabel={game.title}
      style={[styles.card, style]}
    >
      <Image source={{ uri: url }} style={styles.cardImage} contentFit="cover" {...imageArrival(url)} />
    </Pressable>
  );
}

function ScrollingHand({ games }: { games: VitrineGame[] }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(event => {
    scrollX.set(event.contentOffset.x);
  });
  const cardWidth = Math.min(150, width * 0.34);
  const step = cardWidth - 14;
  return (
    <Animated.FlatList
      horizontal
      data={games}
      keyExtractor={game => game.id}
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsHorizontalScrollIndicator={false}
      removeClippedSubviews={false}
      initialNumToRender={6}
      windowSize={5}
      getItemLayout={(_data, index) => ({ length: step, offset: spacing.lg + step * index, index })}
      accessibilityLabel="Jogos favoritos"
      style={[styles.scrollingHand, { height: cardWidth * 1.33 + 32 }]}
      contentContainerStyle={{ paddingLeft: spacing.lg, paddingRight: spacing.lg + cardWidth - step, paddingTop: 6 }}
      renderItem={({ item, index }) => (
        <ScrollingCard game={item} center={spacing.lg + index * step + cardWidth / 2} step={step} cardWidth={cardWidth} viewport={width} scrollX={scrollX} />
      )}
    />
  );
}

function ScrollingCard({ game, center, step, cardWidth, viewport, scrollX }: {
  game: VitrineGame;
  center: number;
  step: number;
  cardWidth: number;
  viewport: number;
  scrollX: SharedValue<number>;
}) {
  const lean = useAnimatedStyle(() => {
    const offset = Math.max(-1.2, Math.min(1.2, (center - scrollX.get()) / (viewport / 2) - 1));
    return { transform: [{ translateY: offset * offset * 12 }, { rotate: `${offset * 5}deg` }] };
  });
  return (
    <Animated.View style={[{ width: step, height: cardWidth * 1.33 }, lean]}>
      <HandCard game={game} style={{ width: cardWidth }} />
    </Animated.View>
  );
}

function FavoritesHand({ games }: { games: VitrineGame[] }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const count = games.length;
  const available = Math.min(width, 560) - spacing.lg * 2;
  const cardWidth = Math.min(150, available / (1 + (count - 1) * 0.5));
  const step = count > 1 ? Math.min(cardWidth + 10, (available - cardWidth) / (count - 1)) : 0;
  return (
    <View style={[styles.hand, { width: available, height: cardWidth * 1.33 + 28 }]} accessibilityLabel="Jogos favoritos">
      {games.map((game, index) => {
        const offset = index - (count - 1) / 2;
        const tilt = count === 1 ? -2 : offset * (count === 2 ? 3 : count === 5 ? 2.2 : 2.6);
        const drop = offset * offset * (count === 5 ? 3 : 4);
        return (
          <HandCard
            key={game.id}
            game={game}
            style={{
              width: cardWidth,
              left: available / 2 - cardWidth / 2 + offset * step,
              transform: [{ translateY: drop }, { rotate: `${tilt}deg` }],
              zIndex: 10 - Math.abs(Math.round(offset)),
            }}
          />
        );
      })}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  backdrop: { marginHorizontal: -spacing.lg },
  identity: { alignItems: 'center' },
  bio: { fontSize: 16, lineHeight: 22, marginTop: spacing.xs, textAlign: 'center', color: colors.zinc300 },
  favorites: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.lg },
  scrollingHand: { flexGrow: 0, marginHorizontal: -spacing.lg },
  hand: { alignSelf: 'center' },
  card: { position: 'absolute', top: 0, borderRadius: radii.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: colors.zinc900, elevation: 6, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 8 } },
  cardImage: { width: '100%', aspectRatio: 3 / 4 },
}));
