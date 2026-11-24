import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  FAVORITE_SLOTS,
  backdropGames,
  backdropIntensity,
  backdropTone,
  formatStarsNumber,
  ratingDistribution,
  type AvatarCrop,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Avatar } from '@/components/Avatar';
import { Fade } from '@/components/Fade';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { useFavorites, useProfileShowcase, useProfileStats } from '@/state/diary-queries';

const BACKDROP_HEIGHT = 168;

/**
 * A profile as a showcase (the web's profile vitrine): a backdrop made of the favorite covers in the
 * person's tone and intensity, the avatar and name, the favorites as a fanned hand of 1–5 cards and the
 * numbers (games this year, finished, average, followers). Editing the showcase stays on the web for now.
 */
export function ProfileVitrine({ userId, name, bio, avatarUrl, avatarCrop, actions }: {
  userId: string;
  name: string | null | undefined;
  bio?: string | null;
  avatarUrl: string | null | undefined;
  avatarCrop?: AvatarCrop | null;
  /** Buttons beside the name (edit, follow). */
  actions?: ReactNode;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const favorites = useFavorites(userId);
  const showcase = useProfileShowcase(userId);
  const stats = useProfileStats(userId);
  const entries = favorites.data ?? [];
  const highlights = entries.filter(entry => entry.position).map(entry => entry.game);
  const hand = (highlights.length ? highlights : entries.map(entry => entry.game)).slice(0, FAVORITE_SLOTS);
  const panels = backdropGames(showcase.data?.gameIds, entries.map(entry => entry.game), hand);
  const tone = backdropTone(showcase.data?.tone);
  const intensity = backdropIntensity(showcase.data?.intensity) / 100;
  const tint = tone.key === 'accent' ? colors.violet400 : `hsl(${tone.hue}, ${tone.saturation}%, ${Math.round(38 * tone.depth)}%)`;
  const visible = stats.data?.visible ? stats.data : null;

  return (
    <View>
      <View style={styles.backdrop} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {panels.length ? (
          <View style={styles.panels}>
            {panels.map(game => (
              <Image key={game.id} source={{ uri: gameCoverUrl(game.image_url) }} style={styles.panel} contentFit="cover" blurRadius={2} />
            ))}
          </View>
        ) : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: panels.length ? 0.25 + 0.45 * intensity : 0.35 }]} />
        <Fade color={colors.background} height={96} />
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
      {hand.length ? <FavoritesHand games={hand} /> : null}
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

/** The favorites as a hand of cards: centered, all visible, tilted away from the middle. */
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
            <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cardImage} contentFit="cover" />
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
  backdrop: { height: BACKDROP_HEIGHT, marginHorizontal: -spacing.lg, marginTop: -spacing.lg, overflow: 'hidden', backgroundColor: colors.surface },
  panels: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  panel: { flex: 1, height: '100%' },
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
