import { useCallback, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { useFollowPeople, useProfileCard, useProfileDiary, useProfileLists, usePublicProfile } from '@clube-do-jogo/client';
import type { DiaryEntry, FollowDirection, FollowPerson, ListSummary, PublicProfile } from '@clube-do-jogo/data';
import { groupEntriesByMonth, hiddenPeopleNote, lockedProfileLabels, peopleEmptyTitle, profileLabels, profilePath, profileSectionTitles, resolveTheme, sectionsAudience, shouldHideReview } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { usePaintTheme } from '@/theme';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { ListScreen, PageList, Screen, type HeaderProps } from '@/ui/screen';
import { FollowButton } from '@/components/FollowButton';
import { LogDetailSheet, useLogDetail } from './LogDetailSheet';
import { ListCard, ListCardSkeleton } from '@/components/ListCard';
import { DiaryMonthTitle, DiaryRow, ReviewEntry } from './parts';

type Person = Pick<PublicProfile, 'id' | 'slug' | 'name'> & Partial<Pick<PublicProfile, 'can_view' | 'profile_locked' | 'profile_theme'>>;

function usePerson(profileId: string): { data: Person | null | undefined } {
  const { isDemo } = useApp();
  const card = usePublicProfile(profileId);
  const demo = useProfileCard(profileId);
  usePaintTheme(isDemo ? null : resolveTheme(card.data?.profile_theme));
  return { data: isDemo ? demo.data && { id: demo.data.id, name: demo.data.name } : card.data };
}

function usePageFrame(profileId: string, title: string, person: Person | null | undefined): { bar: HeaderProps; blocked: ReactNode } {
  const { userId } = useApp();
  const subtitle = person ? (person.id === userId ? profileLabels.you : person.name || profileLabels.personFallback) : undefined;
  let blocked: ReactNode = null;
  if (person === null) blocked = <EmptyState icon="user-round" title={profileLabels.notFoundTitle} message={profileLabels.notFoundMessage} />;
  else if (person?.can_view === false)
    blocked =
      person.profile_locked === true ? (
        <EmptyState icon="lock" title={lockedProfileLabels.title} message={lockedProfileLabels.message} action={<FollowButton userId={person.id} name={person.name || profileLabels.personFallback} locked />} />
      ) : (
        <EmptyState icon="user-round" title={lockedProfileLabels.unavailableTitle} message={lockedProfileLabels.unavailable} />
      );
  return { bar: { title, subtitle, back: profilePath({ id: profileId, slug: person?.slug }, userId) }, blocked };
}

function ListPage({ profileId, title, person, children }: { profileId: string; title: string; person: Person | null | undefined; children: ReactNode }) {
  const { bar, blocked } = usePageFrame(profileId, title, person);
  if (blocked) return <Screen {...bar}>{blocked}</Screen>;
  return <ListScreen {...bar}>{children}</ListScreen>;
}

function PeopleSkeleton() {
  return (
    <Card>
      {[0, 1, 2, 3, 4].map((index) => (
        <View key={index} className={`min-h-[4rem] flex-row items-center gap-3 px-4 py-2 ${index ? 'border-t-hairline border-separator' : ''}`}>
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-2/5" />
        </View>
      ))}
    </Card>
  );
}

function PersonRow({ person }: { person: FollowPerson }) {
  const { userId } = useApp();
  const name = person.is_self ? profileLabels.you : person.name;
  return (
    <View className="min-h-[4rem] flex-row items-center gap-3 px-4 py-2">
      <Press feedback="none" label={person.name} onPress={() => go(profilePath(person, userId))} className="min-w-0 flex-1 flex-row items-center gap-3">
        <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={40} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-body text-label">
            {name}
          </Text>
          {person.bio ? (
            <Text numberOfLines={1} className="text-footnote text-label-2">
              {person.bio}
            </Text>
          ) : null}
        </View>
      </Press>
      {person.is_self ? null : <FollowButton userId={person.id} name={person.name} locked={person.profile_locked} size="sm" />}
    </View>
  );
}

type PersonItem = { key: string; person: FollowPerson; first: boolean; last: boolean };
const itemKey = (item: { key: string }) => item.key;

export function ProfilePeopleScreen({ profileId, direction }: { profileId: string; direction: FollowDirection }) {
  const { userId } = useApp();
  const person = usePerson(profileId);
  const people = useFollowPeople(profileId, direction);
  const self = profileId === userId;
  const name = person.data?.name || profileLabels.someone;
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const page = people.data;
  const items = useMemo<PersonItem[]>(() => (page?.people ?? []).map((entry, at, all) => ({ key: entry.id, person: entry, first: at === 0, last: at === all.length - 1 })), [page]);
  const render = useCallback(
    ({ item }: { item: PersonItem }) => (
      <CardRow look={{ color, radius, edge }} first={item.first} last={item.last} separator="full">
        <PersonRow person={item.person} />
      </CardRow>
    ),
    [color, radius, edge],
  );
  const nobody = <EmptyState icon="users-round" title={peopleEmptyTitle(direction, self, name)} message={self && direction === 'following' ? profileLabels.findPeople : undefined} />;
  const hiddenNote = page && page.total > 0 && page.hidden > 0 ? <Text className="tabular px-4 text-footnote text-label-2">{hiddenPeopleNote(page.hidden, page.people.length > 0)}</Text> : null;
  return (
    <ListPage profileId={profileId} title={direction === 'followers' ? profileLabels.followers : profileLabels.following} person={person.data}>
      <PageList
        data={items}
        renderItem={render}
        keyExtractor={itemKey}
        gap={8}
        footer={items.length ? hiddenNote : null}
        ListEmptyComponent={
          <QueryState query={people} skeleton={<PeopleSkeleton />}>
            {(loaded) => (!loaded || loaded.total === 0 ? nobody : hiddenNote)}
          </QueryState>
        }
      />
    </ListPage>
  );
}

function DiarySkeleton() {
  return (
    <View>
      <View className="mb-1.5 ml-4 h-6 justify-center">
        <Skeleton className="h-4 w-32" />
      </View>
      <Card>
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <View key={index} className={`min-h-[4.25rem] flex-row items-center gap-3 px-4 py-2 ${index ? 'border-t-hairline border-separator' : ''}`}>
            <Skeleton className="h-10 w-9" />
            <Skeleton className="aspect-[3/4] w-11 rounded-[8px]" />
            <Skeleton className="h-4 w-1/2" />
          </View>
        ))}
      </Card>
    </View>
  );
}

type LogItem =
  | { type: 'month'; key: string; label: string; total: number; first: boolean }
  | { type: 'entry'; key: string; entry: DiaryEntry; first: boolean; last: boolean }
  | { type: 'review'; key: string; entry: DiaryEntry; first: boolean; last: boolean };

function logItems(entries: readonly DiaryEntry[], reviews: boolean): LogItem[] {
  if (reviews) {
    const shown = entries.filter((entry) => entry.review);
    return shown.map((entry, at) => ({ type: 'review', key: entry.id, entry, first: at === 0, last: at === shown.length - 1 }));
  }
  return groupEntriesByMonth(entries).flatMap((month, index): LogItem[] => [
    { type: 'month', key: `month:${month.key}`, label: month.label, total: month.entries.length, first: index === 0 },
    ...month.entries.map((entry, at): LogItem => ({ type: 'entry', key: entry.id, entry, first: at === 0, last: at === month.entries.length - 1 })),
  ]);
}

const logType = (item: LogItem) => item.type;

function LogsScreen({ profileId, title, reviews = false }: { profileId: string; title: string; reviews?: boolean }) {
  const { userId } = useApp();
  const person = usePerson(profileId);
  const audience = sectionsAudience(profileId === userId, null);
  const diary = useProfileDiary(profileId, audience);
  const detail = useLogDetail(
    (entry) => !audience && entry.user_id === userId,
  );
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const entries = diary.data?.entries;
  const items = useMemo(() => logItems(entries ?? [], reviews), [entries, reviews]);
  const show = detail.show;
  const render = useCallback(
    ({ item }: { item: LogItem }) => {
      if (item.type === 'month')
        return (
          <View style={{ paddingTop: item.first ? 0 : 24 }}>
            <DiaryMonthTitle label={item.label} total={item.total} />
          </View>
        );
      return (
        <CardRow look={{ color, radius, edge }} first={item.first} last={item.last} separator="full">
          {item.type === 'review' ? <ReviewEntry entry={item.entry} onOpen={show} masked={audience ? item.entry.spoiler : shouldHideReview(item.entry, userId)} /> : <DiaryRow entry={item.entry} onOpen={show} />}
        </CardRow>
      );
    },
    [color, radius, edge, show, audience, userId],
  );
  const nothing = <EmptyState icon="book-open" title={profileLabels.nothingHere} message={profileLabels.sharedOnly} />;
  return (
    <>
      <ListPage profileId={profileId} title={title} person={person.data}>
        <PageList
          data={items}
          renderItem={render}
          keyExtractor={itemKey}
          getItemType={logType}
          ListEmptyComponent={
            <QueryState query={diary} skeleton={<DiarySkeleton />}>
              {() => nothing}
            </QueryState>
          }
          footer={
            items.length && diary.data?.hasMore ? (
              <View className="items-center">
                <Button variant="gray" title={profileLabels.olderEntries} loading={diary.loadingMore} onPress={() => void diary.loadMore()} />
              </View>
            ) : null
          }
        />
      </ListPage>
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={person.data?.name} />
    </>
  );
}

export function ProfileDiaryScreen({ profileId }: { profileId: string }) {
  return <LogsScreen profileId={profileId} title={profileSectionTitles.games} />;
}

export function ProfileReviewsScreen({ profileId }: { profileId: string }) {
  return <LogsScreen profileId={profileId} title={profileSectionTitles.reviews} reviews />;
}

function ListGap() {
  return <View className="h-3" />;
}

const listKey = (list: ListSummary) => list.id;
const renderList = ({ item }: { item: ListSummary }) => <ListCard list={item} />;

export function ProfileListsScreen({ profileId }: { profileId: string }) {
  const { userId } = useApp();
  const person = usePerson(profileId);
  const lists = useProfileLists(profileId, sectionsAudience(profileId === userId, null));
  return (
    <ListPage profileId={profileId} title={profileSectionTitles.lists} person={person.data}>
      <PageList
        data={lists.data ?? []}
        renderItem={renderList}
        keyExtractor={listKey}
        ItemSeparatorComponent={ListGap}
        ListEmptyComponent={
          <QueryState
            query={lists}
            skeleton={
              <View className="gap-3">
                <ListCardSkeleton />
                <ListCardSkeleton />
                <ListCardSkeleton />
              </View>
            }
          >
            {() => <EmptyState icon="list-plus" title={profileLabels.noLists} message={profileLabels.sharedListsOnly} />}
          </QueryState>
        }
      />
    </ListPage>
  );
}
