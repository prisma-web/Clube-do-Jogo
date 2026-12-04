import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import {
  backdropIntensity,
  largestImageUrl,
  profileCoverTone,
  type AvatarCrop,
} from '@clube-do-jogo/domain';
import { ImageGalleryModal } from '@/features/media/ImageGalleryModal';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { useProfileStats } from '@/state/diary-queries';
import { radii, spacing, themedStyles } from '@/theme';
import { FollowNumbers } from './FollowNumbers';
import { ProfileFinished } from './ProfileFinished';
import { ProfileIdentity } from './ProfileIdentity';
import { VitrineBand, framingMap, useVitrineData, type VitrineGame } from './VitrineBand';
import { handLayout } from './vitrine-geometry';

type VitrinePerson = {
  userId: string;
  name: string | null | undefined;
  bio?: string | null;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
  children: ReactNode;
};

export function ProfileVitrine({ children, ...person }: VitrinePerson) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { userId } = person;
  const stats = useProfileStats(userId);
  const { hand, settled, games: cover, showcase } = useVitrineData(userId);
  const games = useMemo(() => (settled ? cover : []), [cover, settled]);
  const framing = useMemo(() => framingMap(games, showcase?.framing), [games, showcase?.framing]);

  return (
    <VitrineFrame
      {...person}
      linked
      band={
        <VitrineBand
          seed={userId}
          cuts={showcase?.cuts}
          games={games}
          framing={framing}
          tone={profileCoverTone(showcase)}
          intensity={backdropIntensity(showcase?.intensity)}
          width={width}
          blank={settled}
        />
      }
    >
      <View style={(!settled || stats.isLoading) && styles.pending}>
        {hand.length ? <FavoritesHand games={hand} /> : null}
        <ProfileFinished userId={userId} />
        {children}
      </View>
    </VitrineFrame>
  );
}

export function ClosedVitrine({ children, ...person }: VitrinePerson) {
  const { width } = useWindowDimensions();
  return (
    <VitrineFrame
      {...person}
      linked={false}
      band={<VitrineBand seed={person.userId} games={[]} framing={{}} tone={profileCoverTone(null)} intensity={backdropIntensity(null)} width={width} blank />}
    >
      {children}
    </VitrineFrame>
  );
}

function VitrineFrame({ userId, name, bio, avatarUrl, avatarCrop, band, linked, children }: VitrinePerson & { band: ReactNode; linked: boolean }) {
  const styles = useStyles();
  const [photoOpen, setPhotoOpen] = useState(false);
  return (
    <View>
      <View style={styles.backdrop} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {band}
        <View style={styles.settle} />
      </View>
      <View style={styles.identity}>
        <ProfileIdentity name={name} avatarUrl={avatarUrl} avatarCrop={avatarCrop} onOpenPhoto={avatarUrl ? () => setPhotoOpen(true) : undefined} />
        {bio ? <Text style={styles.bio}>{bio}</Text> : null}
      </View>
      {photoOpen && avatarUrl ? (
        <ImageGalleryModal
          visible
          title={`Foto de ${name || 'membro'}`}
          images={[largestImageUrl(avatarUrl)]}
          activeIndex={0}
          onActiveIndexChange={() => undefined}
          onClose={() => setPhotoOpen(false)}
        />
      ) : null}
      <FollowNumbers userId={userId} linked={linked} />
      {children}
    </View>
  );
}

function FavoritesHand({ games }: { games: VitrineGame[] }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(event => {
    scrollX.set(event.contentOffset.x);
  });
  const { cardWidth, step, inset, scrolls } = handLayout(games.length, width);
  return (
    <Animated.FlatList
      horizontal
      data={games}
      keyExtractor={game => game.id}
      onScroll={onScroll}
      scrollEventThrottle={16}
      scrollEnabled={scrolls}
      showsHorizontalScrollIndicator={false}
      removeClippedSubviews={false}
      initialNumToRender={6}
      windowSize={5}
      getItemLayout={(_data, index) => ({ length: step, offset: inset + step * index, index })}
      accessibilityLabel="Jogos favoritos"
      style={styles.hand}
      contentContainerStyle={{ paddingLeft: inset, paddingRight: inset + cardWidth - step, paddingTop: spacing.md, paddingBottom: spacing.xxl }}
      renderItem={({ item, index }) => (
        <HandCard game={item} center={inset + index * step + cardWidth / 2} step={step} cardWidth={cardWidth} viewport={width} scrollX={scrollX} />
      )}
    />
  );
}

function HandCard({ game, center, step, cardWidth, viewport, scrollX }: {
  game: VitrineGame;
  center: number;
  step: number;
  cardWidth: number;
  viewport: number;
  scrollX: SharedValue<number>;
}) {
  const styles = useStyles();
  const router = useRouter();
  const url = gameCoverUrl(game.image_url);
  const lean = useAnimatedStyle(() => {
    const offset = Math.max(-1.2, Math.min(1.2, (center - scrollX.get()) / (viewport / 2) - 1));
    return { transform: [{ translateY: offset * offset * 14 }, { rotate: `${offset * 5}deg` }] };
  });
  return (
    <View style={{ width: step }}>
      <Animated.View style={[{ width: cardWidth }, lean]}>
        <Pressable
          onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } })}
          accessibilityRole="button"
          accessibilityLabel={game.title}
          style={styles.card}
        >
          <Image source={{ uri: url }} style={styles.cardImage} contentFit="cover" {...imageArrival(url)} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  backdrop: { marginHorizontal: -spacing.lg },
  settle: { position: 'absolute', top: '100%', left: 0, right: 0, height: 200, experimental_backgroundImage: `linear-gradient(to bottom, ${colors.background}, ${colors.background}00)` },
  identity: { alignItems: 'center' },
  bio: { fontSize: 16, lineHeight: 22, marginTop: 2, textAlign: 'center', color: colors.zinc300 },
  pending: { display: 'none' },
  hand: { flexGrow: 0, marginHorizontal: -spacing.lg },
  card: { borderRadius: radii.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: colors.zinc900, elevation: 6, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 8 } },
  cardImage: { width: '100%', aspectRatio: 3 / 4 },
}));
