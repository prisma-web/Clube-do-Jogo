import { useMemo, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import {
  backdropIntensity,
  backdropTone,
  profileNumbers,
  type AvatarCrop,
} from '@clube-do-jogo/domain';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { Avatar } from '@/components/Avatar';
import { pressedStyle, radii, spacing, themedStyles, typography } from '@/theme';
import { useProfileStats } from '@/state/diary-queries';
import { VitrineBand, framingMap, useVitrineData, type VitrineGame } from './VitrineBand';

const FAN_MAX = 5;

export function ProfileVitrine({ userId, name, bio, avatarUrl, avatarCrop, actions, onEditFavorites }: {
  userId: string;
  name: string | null | undefined;
  bio?: string | null;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
  actions?: ReactNode;
  onEditFavorites?: () => void;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const vitrine = useVitrineData(userId);
  const stats = useProfileStats(userId);
  const hand = vitrine.hand;
  const settled = vitrine.settled && !stats.isLoading;
  const games = useMemo(() => (settled ? vitrine.games : []), [settled, vitrine.games]);
  const framing = useMemo(() => framingMap(games, vitrine.showcase?.framing), [games, vitrine.showcase?.framing]);
  const numbers = stats.data?.visible ? profileNumbers(stats.data) : [];

  return (
    <View>
      <View style={styles.backdrop} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <VitrineBand
          seed={userId}
          games={games}
          framing={framing}
          tone={backdropTone(vitrine.showcase?.tone)}
          intensity={backdropIntensity(vitrine.showcase?.intensity)}
          width={width}
          blank={settled}
        />
      </View>
      <View style={styles.identity}>
        <View style={styles.avatarRing}>
          <Avatar uri={avatarUrl} crop={avatarCrop} name={name} size={84} />
        </View>
        <View style={styles.nameBlock}>
          <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{name || 'Membro'}</Text>
        </View>
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      {bio ? <Text style={styles.bio}>{bio}</Text> : null}
      {stats.isLoading || numbers.length ? (
        <View style={styles.numbers} accessibilityLabel="Números do perfil">
          {numbers.map(({ key, value, label }) => (
            <View key={key} style={styles.number} accessible accessibilityLabel={`${value} ${label}`}>
              <Text style={styles.numberValue} numberOfLines={1}>{value}</Text>
              <Text style={styles.numberLabel} numberOfLines={1}>{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {settled && hand.length ? hand.length > FAN_MAX ? <ScrollingHand games={hand} /> : <FavoritesHand games={hand} /> : null}
      {vitrine.failed && onEditFavorites && !vitrine.favorites.length ? (
        <Pressable onPress={vitrine.retry} accessibilityRole="button" hitSlop={6} style={pressedStyle(styles.organize)}>
          <Text style={styles.organizeLabel}>Favoritos não carregaram. Tentar novamente</Text>
        </Pressable>
      ) : null}
      {settled && onEditFavorites && vitrine.favorites.length ? (
        <Pressable onPress={onEditFavorites} accessibilityRole="button" hitSlop={6} style={pressedStyle(styles.organize)}>
          <Text style={styles.organizeLabel}>Organizar favoritos</Text>
        </Pressable>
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
  const cardWidth = Math.min(118, width * 0.26);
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
  const cardWidth = Math.min(count === 1 ? 150 : count === 2 ? 138 : 118, (available + (count - 1) * 18) / count);
  const step = count > 1 ? Math.min(cardWidth + 10, (available - cardWidth) / (count - 1)) : 0;
  return (
    <View style={[styles.hand, { height: cardWidth * 1.33 + 28 }]} accessibilityLabel="Jogos favoritos">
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
  backdrop: { marginHorizontal: -spacing.lg, marginTop: -spacing.lg },
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, marginTop: -44 },
  avatarRing: { borderRadius: radii.full, borderWidth: 3, borderColor: colors.background },
  nameBlock: { flex: 1, minWidth: 0, paddingBottom: 4 },
  name: { ...typography.h2, fontSize: 24, color: colors.foreground },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  bio: { fontSize: 14, lineHeight: 20, color: colors.zinc300, marginTop: spacing.md },
  numbers: { flexDirection: 'row', justifyContent: 'center', minHeight: 48, marginTop: spacing.lg },
  number: { flex: 1, maxWidth: 128, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 1 },
  numberValue: { fontSize: 18, fontWeight: '800', color: colors.foreground, fontVariant: ['tabular-nums'] },
  numberLabel: { fontSize: 13, color: colors.zinc400 },
  scrollingHand: { marginTop: spacing.lg, marginHorizontal: -spacing.lg },
  organize: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.md },
  organizeLabel: { fontSize: 14, fontWeight: '600', color: colors.violet300 },
  hand: { marginTop: spacing.xl, alignSelf: 'stretch' },
  card: { position: 'absolute', top: 0, borderRadius: radii.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: colors.zinc900, elevation: 6, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 8 } },
  cardImage: { width: '100%', aspectRatio: 3 / 4 },
}));
