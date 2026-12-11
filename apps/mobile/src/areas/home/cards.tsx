import { Fragment } from 'react';
import { View } from 'react-native';
import { useClubCards, useGotyCard, useGotyEdition, usePendingVotes, useMeetings, useUnreadSummary } from '@clube-do-jogo/client';
import {
  clubHomeHref,
  GOTY_2026_DEFAULT_EVENT,
  GOTY_2026_OFFICIAL_CATEGORIES,
  GOTY_PATH,
  gameHref,
  gotyCardSummary,
  gotyCopy,
  gotyGamePageId,
  gotyPhase,
  gotyTiming,
  pendingVotesCall,
  pendingVotesMessage,
  quickVotingHref,
  votingProgressLabels,
  type GotyNomineeKind,
} from '@clube-do-jogo/domain';
import { nextMeeting } from '@clube-do-jogo/domain/meetings';
import { formatEventDate } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { Poster } from '@/ui/media';
import { Badge } from '@/ui/badges';
import { ClubMark } from '@/components/club-mark';
import { Card } from '@/ui/list';
import { bounded } from '@/ui/bounded';

const GOTY_CARD_NOMINEES = 6;

export function ClubStrip() {
  const { club, ready } = useApp();
  const cards = useClubCards();
  const meetings = useMeetings(club?.id);
  const unread = useUnreadSummary().data?.clubs[club?.id ?? ''] ?? 0;
  if (!club) return ready ? null : <Skeleton className="h-[4.25rem] w-full rounded-card" />;
  const game = cards.data?.find((card) => card.club_id === club.id)?.cycle?.game;
  const meeting = meetings.data ? nextMeeting(meetings.data) : null;
  const detail = meeting?.starts_at ? `Encontro ${formatEventDate(meeting.starts_at)}` : game?.title;
  return (
    <Card>
    <Press feedback="row" label={club.name} onPress={() => go(clubHomeHref(club.slug))} className="h-[4.25rem] flex-row items-center gap-3 px-3">
      <View className="w-10 shrink-0 items-center">
        {game ? (
          <Poster src={game.image_url} title={game.title} thumb width={40} />
        ) : (
          <ClubMark club={club} size={40} />
        )}
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-headline text-label">
          {club.name}
        </Text>
        <Text numberOfLines={1} className="h-5 text-subhead text-label-2">
          {detail ?? ''}
        </Text>
      </View>
      <Badge count={unread} label={`${unread} novidades no clube`} />
      <Icon name="chevron-right" size={20} color="label-3" />
    </Press>
    </Card>
  );
}

export function PendingVotesCard() {
  const clubs = usePendingVotes().data ?? [];
  if (!clubs.length) return null;
  return (
    <Card>
      <View accessibilityLabel="Votações com jogos sem o seu voto">
      {clubs.map((club, index) => (
        <Fragment key={club.clubId}>
          {index > 0 ? <View className="h-hairline bg-separator" /> : null}
          <Press feedback="row" label={`${pendingVotesMessage(club.pending)} em ${club.clubName}. ${votingProgressLabels.quickVoting}`} onPress={() => go(quickVotingHref(club.clubSlug))} className="flex-row items-center gap-3 px-3 py-2.5">
            <View className="size-9 shrink-0 items-center justify-center rounded-full bg-accent/15">
              <Icon name="zap" size={18} color="accent" />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-subhead font-semibold text-label">{pendingVotesCall(club.pending)}</Text>
              <Text numberOfLines={2} className="text-footnote text-label-2">
                {club.clubName}
              </Text>
            </View>
            <Icon name="chevron-right" size={16} color="label-3" />
          </Press>
        </Fragment>
      ))}
      </View>
    </Card>
  );
}

const kindIcon: Record<GotyNomineeKind, IconName> = {
  game: 'gamepad-2',
  performance: 'mic-2',
  adaptation: 'film',
  creator: 'video',
  esports_athlete: 'trophy',
  esports_team: 'trophy',
  user_creation: 'users',
};

function NomineeTile({ title, imageUrl, kind, gameId }: { title: string; imageUrl: string | null; kind: GotyNomineeKind; gameId: string | null }) {
  const open = gameId ? () => go(gameHref(gameId)) : undefined;
  return (
    <View className="flex-1">
      {imageUrl?.trim() ? (
        <Poster src={imageUrl} title={title} thumb radius={6} className="w-full" onPress={open} />
      ) : (
        <View accessibilityLabel={title} className="aspect-[3/4] w-full items-center justify-center rounded-[6px] border-hairline border-separator bg-fill-3">
          <Icon name={kindIcon[kind] ?? 'award'} size={16} color="label-3" />
        </View>
      )}
    </View>
  );
}

function GotyCardSkeleton() {
  return (
    <Card>
    <View accessibilityElementsHidden className="p-4">
      <Skeleton className="h-[1.375rem] w-1/3" />
      <View className="mt-3 flex-row gap-1.5">
        {Array.from({ length: GOTY_CARD_NOMINEES }, (_, index) => (
          <View key={index} className="flex-1">
            <Skeleton className="aspect-[3/4] rounded-[6px]" />
          </View>
        ))}
      </View>
      <Skeleton className="mt-3 h-11 w-1/2" />
    </View>
    </Card>
  );
}

export function GotyAnonCard() {
  return (
    <Card>
    <Press feedback="row" label={GOTY_2026_DEFAULT_EVENT.title} onPress={() => go(GOTY_PATH)} className="flex-row items-center gap-4 p-4">
      <View className="min-w-0 flex-1">
        <Text className="text-headline text-label">{GOTY_2026_DEFAULT_EVENT.title}</Text>
        <Text className="text-subhead text-label-2">{gotyCopy.cardInvite}</Text>
      </View>
      <Button size="sm" title={gotyCopy.cardGuess} onPress={() => go(GOTY_PATH)} />
    </Press>
    </Card>
  );
}

export function GotyCard() {
  const edition = useGotyEdition();
  const event = edition.data;
  const card = useGotyCard(event?.edition_year);
  if (!event) return edition.error ? null : <GotyCardSkeleton />;
  if (!card.data && !card.error) return <GotyCardSkeleton />;
  const phase = gotyPhase(event);
  const total = GOTY_2026_OFFICIAL_CATEGORIES.length;
  const summary = gotyCardSummary(phase, card.data?.answered, total);
  const lineup = card.data?.nominees.slice(0, GOTY_CARD_NOMINEES) ?? [];
  return (
    <Card>
    <View accessibilityLabel={event.title}>
      <Press feedback="row" label={gotyCopy.cardOpenLabel} onPress={() => go(GOTY_PATH)} className="px-4 pb-3 pt-4">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-headline text-label">{event.title}</Text>
          <Text className="text-footnote text-label-2">{gotyCopy.ceremonyHost}</Text>
        </View>
        <View className="mt-3 flex-row gap-1.5">
          {lineup.length
            ? bounded(lineup, GOTY_CARD_NOMINEES).map((nominee) => <NomineeTile key={nominee.id} title={nominee.title} imageUrl={nominee.image_url} kind={nominee.nominee_kind} gameId={gotyGamePageId(nominee.game_id)} />)
            : Array.from({ length: GOTY_CARD_NOMINEES }, (_, index) => (
                <View key={index} className="flex-1">
                  <View className="aspect-[3/4] rounded-[6px] bg-fill-4" />
                </View>
              ))}
        </View>
      </Press>
      <View className="flex-row items-center gap-4 px-4 pb-4">
        <View className="min-w-0 flex-1">
          <Text className="tabular text-body font-medium text-label">{summary.line}</Text>
          <Text numberOfLines={1} className="mt-0.5 text-subhead text-label-2">
            {gotyTiming(event)}
          </Text>
        </View>
        <Button size="sm" variant={summary.primary ? 'filled' : 'tinted'} title={summary.action} onPress={() => go(GOTY_PATH)} />
      </View>
    </View>
    </Card>
  );
}

export function useGotyLast() {
  const event = useGotyEdition().data;
  return event ? gotyPhase(event) !== 'open' : false;
}
