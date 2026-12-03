import { useMemo, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  backdropIntensity,
  backdropTone,
  formatStarsNumber,
  ratingDistribution,
  type AvatarCrop,
} from '@clube-do-jogo/domain';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { Avatar } from '@/components/Avatar';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { useProfileStats } from '@/state/diary-queries';
import { VitrineBand, framingMap, useVitrineData } from './VitrineBand';

export function ProfileVitrine({ userId, name, bio, avatarUrl, avatarCrop, actions }: {
  userId: string;
  name: string | null | undefined;
  bio?: string | null;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
  actions?: ReactNode;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const vitrine = useVitrineData(userId);
  const stats = useProfileStats(userId);
  const hand = vitrine.hand;
  const settled = vitrine.settled && !stats.isLoading;
  const games = useMemo(() => (settled ? vitrine.games : []), [settled, vitrine.games]);
  const framing = useMemo(() => framingMap(games, vitrine.showcase?.framing), [games, vitrine.showcase?.framing]);
  const visible = settled && stats.data?.visible ? stats.data : null;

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
        />
      </View>
      <View style={styles.identity}>
        <View style={styles.avatarRing}>
          <Avatar uri={avatarUrl} crop={avatarCrop} name={name} size={84} />
        </View>
        <View style={styles.nameBlock}>
          <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{name || 'Membro'}</Text>
          {visible ? (
            <Text style={styles.follows}>
              <Text style={styles.followsValue}>{visible.followers}</Text> seguidores · <Text style={styles.followsValue}>{visible.following}</Text> seguindo
            </Text>
          ) : null}
        </View>
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      {bio ? <Text style={styles.bio}>{bio}</Text> : null}
      {settled && hand.length ? <FavoritesHand games={hand} /> : null}
      {visible ? (
        <View style={styles.stats}>
          <Stat value={String(visible.games_this_year)} label="no ano" />
          <Stat value={String(visible.finished)} label={visible.finished === 1 ? 'finalizado' : 'finalizados'} />
          <Stat value={visible.average_rating ? formatStarsNumber(Math.round(visible.average_rating)) : '–'} label="nota média" star={Boolean(visible.average_rating)} />
          <Stat value={String(visible.logs)} label={visible.logs === 1 ? 'registro' : 'registros'} />
        </View>
      ) : null}
      {visible && Object.values(visible.rating_distribution || {}).some(Boolean) ? (
        <Distribution counts={ratingDistribution(visible.rating_distribution)} />
      ) : null}
    </View>
  );
}

function FavoritesHand({ games }: { games: ReadonlyArray<{ id: string; title: string; image_url: string | null }> }) {
  const styles = useStyles();
  const router = useRouter();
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
          <Pressable
            key={game.id}
            onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } })}
            accessibilityRole="button"
            accessibilityLabel={game.title}
            style={[
              styles.card,
              {
                width: cardWidth,
                left: available / 2 - cardWidth / 2 + offset * step,
                transform: [{ translateY: drop }, { rotate: `${tilt}deg` }],
                zIndex: 10 - Math.abs(Math.round(offset)),
              },
            ]}
          >
            <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cardImage} contentFit="cover" {...imageArrival(gameCoverUrl(game.image_url))} />
          </Pressable>
        );
      })}
    </View>
  );
}

function Stat({ value, label, star }: { value: string; label: string; star?: boolean }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <View style={styles.statValueRow}>
        {star ? <Ionicons name="star" size={14} color={colors.amber400} /> : null}
        <Text style={styles.statValue}>{value}</Text>
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Distribution({ counts }: { counts: number[] }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const max = Math.max(1, ...counts);
  return (
    <View style={styles.distribution} accessibilityLabel={`Distribuição das notas: ${counts.map((count, index) => `${(index + 1) / 2} estrelas, ${count}`).join('; ')}`}>
      <Ionicons name="star" size={10} color={colors.zinc500} />
      <View style={styles.bars}>
        {counts.map((count, index) => (
          <View key={index} style={[styles.bar, { height: 4 + (count / max) * 40, opacity: count ? 1 : 0.35 }]} />
        ))}
      </View>
      <View style={styles.fiveStars}>
        {Array.from({ length: 5 }, (_, index) => <Ionicons key={index} name="star" size={8} color={colors.zinc500} />)}
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  backdrop: { marginHorizontal: -spacing.lg, marginTop: -spacing.lg },
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, marginTop: -44 },
  avatarRing: { borderRadius: radii.full, borderWidth: 3, borderColor: colors.background },
  nameBlock: { flex: 1, minWidth: 0, paddingBottom: 4 },
  name: { ...typography.h2, fontSize: 24, color: colors.foreground },
  follows: { fontSize: 13, color: colors.zinc400, marginTop: 2 },
  followsValue: { fontWeight: '800', color: colors.foreground },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  bio: { fontSize: 14, lineHeight: 20, color: colors.zinc300, marginTop: spacing.md },
  hand: { marginTop: spacing.xl, alignSelf: 'stretch' },
  card: { position: 'absolute', top: 0, borderRadius: radii.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: colors.zinc900, elevation: 6, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 8 } },
  cardImage: { width: '100%', aspectRatio: 3 / 4 },
  stats: { flexDirection: 'row', marginTop: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingVertical: spacing.md },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValueRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statValue: { fontSize: 20, fontWeight: '900', color: colors.foreground, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, color: colors.zinc500 },
  distribution: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.md, alignSelf: 'center' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 44 },
  bar: { width: 14, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.violet400 },
  fiveStars: { flexDirection: 'row' },
}));
