import { useMemo } from 'react';
import { View } from 'react-native';
import { useClubBadges, useClubCycles } from '@clube-do-jogo/client';
import { buildClubShelf, clubBadgeDescription, clubBadgesEmptyLabel, clubBadgeTitle, formatMonth, monthClosingLabels, type ClubBadge, type ClubBadgeKind } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameCollection, GameDisplayMenu, type GameEntry } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { Icon, Text, type IconName } from '@/ui/base';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListTitle, SectionHeader } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Screen } from '@/ui/screen';

const badgeTone: Readonly<Record<ClubBadgeKind, string>> = { finish_streak: 'bg-sys-green', first_finisher: 'bg-sys-yellow', comment_of_month: 'bg-sys-blue' };
const badgeIcon: Readonly<Record<ClubBadgeKind, IconName>> = { finish_streak: 'flame', first_finisher: 'flag', comment_of_month: 'message-circle' };

function BadgeCard({ badge }: { badge: ClubBadge }) {
  return (
    <View accessibilityLabel={`${clubBadgeTitle(badge)}, ${badge.game.title}. ${clubBadgeDescription(badge)}`} className="min-w-0 flex-row items-center gap-4 rounded-card bg-surface-card p-3">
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
    </View>
  );
}

export function BadgeShelf({ userId, own }: { userId: string; own: boolean }) {
  const { clubId } = useApp();
  const query = useClubBadges(clubId);
  if (query.isLoading) return own ? <Skeleton className="h-24 w-full rounded-card" /> : null;
  if (query.error) return null;
  const badges = query.data?.[userId] ?? [];
  if (!badges.length && !own) return null;
  return (
    <View>
      <ListTitle aside={badges.length ? <Text className="tabular text-subhead text-label-3">{badges.length}</Text> : undefined}>Selos</ListTitle>
      {badges.length ? (
        <View className="gap-2.5">
          {badges.map((badge) => (
            <BadgeCard key={badge.id} badge={badge} />
          ))}
        </View>
      ) : (
        <Text className="rounded-card bg-surface-card px-4 py-5 text-center text-subhead text-label-2">{clubBadgesEmptyLabel}</Text>
      )}
    </View>
  );
}

export function ClubShelfGames() {
  const { clubId, club, userId, isDemo } = useApp();
  const cycles = useClubCycles(clubId);
  const games = useMemo(
    () =>
      buildClubShelf(cycles.data?.cycles ?? [])
        .filter((box) => box.closed && box.game)
        .reverse()
        .map<GameEntry>((box) => ({
          game: toRegistroGame({ ...box.game!, image_url: box.game!.image_url ?? null }),
          href: club ? `/c/${club.slug}?aba=estante&mes=${box.month}` : undefined,
          hideYear: true,
          showStatus: false,
          meta: (
            <Text numberOfLines={1} className="text-caption text-label-2">
              {box.label}
            </Text>
          ),
        })),
    [club, cycles.data],
  );
  if (!cycles.data) return cycles.error ? null : <Skeleton className="h-48 w-full rounded-card" />;
  if (!games.length) return <EmptyState icon="library" title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />;
  return (
    <View>
      <SectionHeader title="Jogos do clube" action={<GameDisplayMenu />} />
      <View className="mt-2">
        <GameCollection entries={games} signedIn={!!userId || isDemo} />
      </View>
    </View>
  );
}

export function EstantePage() {
  const { userId, club } = useApp();
  return (
    <Screen title={monthClosingLabels.shelf} subtitle={club?.name} back="/clube">
      <ClubShelfGames />
      {userId ? <BadgeShelf userId={userId} own /> : null}
    </Screen>
  );
}
