import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import {
  clubBadgeDescription,
  clubBadgeKindLabels,
  clubBadgesEmptyLabel,
  clubBadgeTitle,
  gameCoverUrl,
  type ClubBadge,
  type ClubBadgeKind,
} from '@clube-do-jogo/domain';
import { formatMonth } from '@/lib/format';
import { useClubBadges } from '@/state/badge-queries';
import { imageArrival } from '@/lib/image-arrival';
import { radii, spacing, themedStyles, typography, useThemeColors, type ThemeColors } from '@/theme';

function badgeTone(colors: ThemeColors, kind: ClubBadgeKind): string {
  if (kind === 'finish_streak') return colors.supportCompleted;
  if (kind === 'first_finisher') return colors.supportVote;
  return colors.supportBacklog;
}

export function useMemberBadge(userId: string): ClubBadge | null {
  return useClubBadges().data?.[userId]?.[0] ?? null;
}

export function badgeMedalLabel(badge: ClubBadge): string {
  return `${clubBadgeTitle(badge)} · ${badge.game.title}`;
}

export function BadgeMedal({ userId }: { userId: string }) {
  const colors = useThemeColors();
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
        style={[styles.medal, { borderColor: badgeTone(colors, badge.kind) }]}
        testID={`badge-medal-${userId}`}
      >
        <Text style={styles.medalEmoji}>{clubBadgeKindLabels[badge.kind].emoji}</Text>
      </Pressable>
      {open ? <Text style={styles.medalLabel} numberOfLines={1}>{label}</Text> : null}
    </View>
  );
}

function BadgeCard({ badge }: { badge: ClubBadge }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const tone = badgeTone(colors, badge.kind);
  return (
    <View
      style={[styles.card, { borderLeftColor: tone }]}
      accessible
      accessibilityLabel={`${clubBadgeTitle(badge)}, ${badge.game.title}. ${clubBadgeDescription(badge)}`}
      testID={`badge-card-${badge.id}`}
    >
      <View>
        <Image source={{ uri: gameCoverUrl(badge.game.image_url) }} style={styles.cover} contentFit="cover" {...imageArrival(gameCoverUrl(badge.game.image_url))} />
        <View style={[styles.cornerMedal, { borderColor: tone }]}>
          <Text style={styles.cornerEmoji}>{clubBadgeKindLabels[badge.kind].emoji}</Text>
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
      <Text style={styles.shelfTitle}>Selos · {badges.length}</Text>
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
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  medalEmoji: { fontSize: 10, lineHeight: 13 },
  medalLabel: { ...typography.tiny, color: colors.zinc300, fontWeight: '700', flexShrink: 1 },
  shelf: { gap: spacing.sm, marginBottom: spacing.lg },
  shelfTitle: { ...typography.tiny, color: colors.zinc500, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1, paddingHorizontal: spacing.xs },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderLeftWidth: 3,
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
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  cornerEmoji: { fontSize: 12, lineHeight: 15 },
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
