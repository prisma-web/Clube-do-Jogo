import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  clubBadgeDescription,
  clubBadgesEmptyLabel,
  clubBadgeTitle,
  gameCoverUrl,
  type ClubBadge,
  type ClubBadgeKind,
} from '@clube-do-jogo/domain';
import { formatMonth } from '@/lib/format';
import { useClubBadges } from '@/state/badge-queries';
import { imageArrival } from '@/lib/image-arrival';
import { badgeInk, badgeTones, radii, spacing, themedStyles, typography } from '@/theme';

const badgeIcon: Readonly<Record<ClubBadgeKind, keyof typeof Ionicons.glyphMap>> = {
  finish_streak: 'flame',
  first_finisher: 'flag',
  comment_of_month: 'chatbubble',
};

export function useMemberBadge(userId: string): ClubBadge | null {
  return useClubBadges().data?.[userId]?.[0] ?? null;
}

export function badgeMedalLabel(badge: ClubBadge): string {
  return `${clubBadgeTitle(badge)} · ${badge.game.title}`;
}

export function BadgeMedal({ userId }: { userId: string }) {
  const styles = useStyles();
  const badge = useMemberBadge(userId);
  const [open, setOpen] = useState(false);
  if (!badge) return null;
  const label = badgeMedalLabel(badge);
  return (
    <View style={styles.medalRow}>
      <Pressable
        onPress={() => setOpen(value => !value)}
        accessibilityRole="button"
        accessibilityLabel={`Selo: ${label}`}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        style={[styles.medal, { backgroundColor: badgeTones[badge.kind] }]}
        testID={`badge-medal-${userId}`}
      >
        <Ionicons name={badgeIcon[badge.kind]} size={11} color={badgeInk} />
      </Pressable>
      {open ? <Text style={styles.medalLabel} numberOfLines={1}>{label}</Text> : null}
    </View>
  );
}

function BadgeCard({ badge }: { badge: ClubBadge }) {
  const styles = useStyles();
  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={`${clubBadgeTitle(badge)}, ${badge.game.title}. ${clubBadgeDescription(badge)}`}
      testID={`badge-card-${badge.id}`}
    >
      <View>
        <Image source={{ uri: gameCoverUrl(badge.game.image_url) }} style={styles.cover} contentFit="cover" {...imageArrival(gameCoverUrl(badge.game.image_url))} />
        <View style={[styles.cornerMedal, { backgroundColor: badgeTones[badge.kind] }]}>
          <Ionicons name={badgeIcon[badge.kind]} size={14} color={badgeInk} />
        </View>
      </View>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={1}>{clubBadgeTitle(badge)}</Text>
        <Text style={styles.cardGame} numberOfLines={1}>{badge.game.title}</Text>
        <Text style={styles.cardMonth}>{formatMonth(badge.month)}</Text>
      </View>
    </View>
  );
}

export function BadgeShelf({ userId, own }: { userId: string; own: boolean }) {
  const styles = useStyles();
  const query = useClubBadges();
  if (query.isPending || query.isError) return null;
  const badges = query.data[userId] ?? [];
  if (!badges.length && !own) return null;
  return (
    <View style={styles.shelf} testID="club-badges">
      <Text style={styles.shelfTitle}>Selos{badges.length ? <Text style={styles.shelfCount}> {badges.length}</Text> : null}</Text>
      {badges.length
        ? badges.map(badge => <BadgeCard key={badge.id} badge={badge} />)
        : <Text style={styles.empty}>{clubBadgesEmptyLabel}</Text>}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  medalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 100, minWidth: 20 },
  medal: {
    flexShrink: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalLabel: { ...typography.tiny, color: colors.zinc300, fontWeight: '700', flexShrink: 1 },
  shelf: { gap: spacing.sm },
  shelfCount: { fontWeight: '400', color: colors.zinc400 },
  shelfTitle: { ...typography.h3, fontSize: 18, color: colors.foreground },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.sm,
    paddingRight: spacing.md,
  },
  cover: { width: 42, height: 56, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  cornerMedal: {
    position: 'absolute',
    right: -8,
    bottom: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, minWidth: 0, gap: 1, marginLeft: spacing.xs },
  cardTitle: { ...typography.h3, color: colors.foreground },
  cardGame: { ...typography.small, color: colors.zinc400 },
  cardMonth: { ...typography.tiny, color: colors.zinc500, fontWeight: '700' },
  empty: {
    ...typography.small,
    color: colors.zinc500,
    textAlign: 'center',
    borderRadius: radii.xl,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.hairline,
    padding: spacing.lg,
  },
}));
