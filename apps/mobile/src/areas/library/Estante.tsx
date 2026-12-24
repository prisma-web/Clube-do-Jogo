import { useMemo } from 'react';
import { View } from 'react-native';
import { useClubBadges, useClubCycles } from '@clube-do-jogo/client';
import { buildClubShelf, clubBadgeDescription, clubBadgesEmptyLabel, clubBadgeTitle, formatMonth, type ClubBadge, type ClubBadgeKind } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameDisplayMenu, type GameEntry } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { Icon, Text, type IconName } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { Skeleton } from '@/ui/feedback';
import { Card, ListTitle, SectionHeader } from '@/ui/list';
import { Poster } from '@/ui/media';

const badgeTone: Readonly<Record<ClubBadgeKind, string>> = { finish_streak: 'bg-sys-green', first_finisher: 'bg-sys-yellow', comment_of_month: 'bg-sys-blue' };
const BADGES_MAX = 60;
const badgeIcon: Readonly<Record<ClubBadgeKind, IconName>> = { finish_streak: 'flame', first_finisher: 'flag', comment_of_month: 'message-circle' };

function BadgeCard({ badge }: { badge: ClubBadge }) {
  return (
    <View accessible accessibilityLabel={`${clubBadgeTitle(badge)}, ${badge.game.title}. ${clubBadgeDescription(badge)}`}>
      <Card className="min-w-0 flex-row items-center gap-4 p-3">
        <View className="shrink-0">
        <Poster src={badge.game.image_url} title={badge.game.title} thumb width={42} />
        <View className={`absolute -bottom-1.5 -right-2.5 size-7 items-center justify-center rounded-full ${badgeTone[badge.kind]}`}>
          <Icon name={badgeIcon[badge.kind]} size={16} color="#ffffff" fill />
        </View>
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-body font-semibold">
          {clubBadgeTitle(badge)}
        </Text>
        <Text numberOfLines={1} className="text-subhead text-label-2">
          {badge.game.title}
        </Text>
        <Text className="text-footnote text-label-3">{formatMonth(badge.month)}</Text>
      </View>
      </Card>
    </View>
  );
}

export function BadgeShelf({ userId, own }: { userId: string; own: boolean }) {
  const { clubId } = useApp();
  const query = useClubBadges(clubId);
  if (query.isLoading) return own ? <Skeleton className="h-24 w-full rounded-card" /> : null;
  if (query.isLoadingError) return null;
  const badges = query.data?.[userId] ?? [];
  if (!badges.length && !own) return null;
  return (
    <View>
      <ListTitle aside={badges.length ? <Text className="tabular text-subhead text-label-3">{badges.length}</Text> : undefined}>Selos</ListTitle>
      {badges.length ? (
        <View className="gap-2.5">
          {bounded(badges, BADGES_MAX).map((badge) => (
            <BadgeCard key={badge.id} badge={badge} />
          ))}
        </View>
      ) : (
        <Card className="px-4 py-5">
          <Text className="text-center text-subhead text-label-2">{clubBadgesEmptyLabel}</Text>
        </Card>
      )}
    </View>
  );
}

export function useClubShelfGames(): GameEntry[] | undefined {
  const { clubId, club } = useApp();
  const cycles = useClubCycles(clubId);
  return useMemo(
    () =>
      cycles.data
        ? buildClubShelf(cycles.data.cycles)
            .filter((box) => box.closed && box.game)
            .reverse()
            .map<GameEntry>((box) => ({
              game: toRegistroGame({ ...box.game!, image_url: box.game!.image_url ?? null }),
              listKey: box.month,
              href: club ? `/c/${club.slug}?aba=estante&mes=${box.month}` : undefined,
              showStatus: false,
              meta: box.label,
            }))
        : undefined,
    [club, cycles.data],
  );
}

export function ClubShelfTitle() {
  return (
    <View className="-mb-4">
      <SectionHeader title="Jogos do clube" action={<GameDisplayMenu />} />
    </View>
  );
}

export function ClubShelfSkeleton() {
  return <Skeleton className="h-48 w-full rounded-card" />;
}
