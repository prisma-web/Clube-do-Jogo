import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useFollowPeople, useProfileCard, useProfileDiary, useProfileLists, usePublicProfile } from '@clube-do-jogo/client';
import type { DiaryEntry, FollowDirection, FollowPerson, PublicProfile } from '@clube-do-jogo/data';
import { hiddenPeopleNote, lockedProfileLabels, peopleEmptyTitle, profileLabels, profileSectionTitles, resolveTheme, sectionsAudience, shouldHideReview } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { usePaintTheme } from '@/theme';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { Screen } from '@/ui/screen';
import { FollowButton } from '@/components/FollowButton';
import { LogDetailSheet, useLogDetail } from './LogDetailSheet';
import { ListCardSkeleton, ListGrid } from '@/components/ListCard';
import { DiaryMonths, profilePath, ReviewCards } from './parts';

type Person = Pick<PublicProfile, 'id' | 'name'> & Partial<Pick<PublicProfile, 'can_view' | 'profile_locked' | 'profile_theme'>>;

function usePerson(profileId: string): { data: Person | null | undefined } {
  const { isDemo } = useApp();
  const card = usePublicProfile(profileId);
  const demo = useProfileCard(profileId);
  usePaintTheme(isDemo ? null : resolveTheme(card.data?.profile_theme));
  return { data: isDemo ? demo.data && { id: demo.data.id, name: demo.data.name } : card.data };
}

function Page({ profileId, title, person, children }: { profileId: string; title: string; person: Person | null | undefined; children: ReactNode }) {
  const { userId } = useApp();
  const subtitle = person ? (person.id === userId ? profileLabels.you : person.name || profileLabels.personFallback) : undefined;
  let body = children;
  if (person === null) body = <EmptyState icon="user-round" title={profileLabels.notFoundTitle} message={profileLabels.notFoundMessage} />;
  else if (person?.can_view === false)
    body =
      person.profile_locked === true ? (
        <EmptyState icon="lock" title={lockedProfileLabels.title} message={lockedProfileLabels.message} action={<FollowButton userId={person.id} name={person.name || profileLabels.personFallback} locked />} />
      ) : (
        <EmptyState icon="user-round" title={lockedProfileLabels.unavailableTitle} message={lockedProfileLabels.unavailable} />
      );
  return (
    <Screen title={title} subtitle={subtitle} back={profilePath(profileId, userId)}>
      {body}
    </Screen>
  );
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

function PersonRow({ person, first }: { person: FollowPerson; first: boolean }) {
  const { userId } = useApp();
  const name = person.is_self ? profileLabels.you : person.name;
  return (
    <View className={`min-h-[4rem] flex-row items-center gap-3 px-4 py-2 ${first ? '' : 'border-t-hairline border-separator'}`}>
      <Press feedback="none" label={person.name} onPress={() => go(profilePath(person.id, userId))} className="min-w-0 flex-1 flex-row items-center gap-3">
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

export function ProfilePeopleScreen({ profileId, direction }: { profileId: string; direction: FollowDirection }) {
  const { userId } = useApp();
  const person = usePerson(profileId);
  const people = useFollowPeople(profileId, direction);
  const self = profileId === userId;
  const name = person.data?.name || profileLabels.someone;
  return (
    <Page profileId={profileId} title={direction === 'followers' ? profileLabels.followers : profileLabels.following} person={person.data}>
      <QueryState query={people} skeleton={<PeopleSkeleton />}>
        {(page) =>
          !page || page.total === 0 ? (
            <EmptyState icon="users-round" title={peopleEmptyTitle(direction, self, name)} message={self && direction === 'following' ? profileLabels.findPeople : undefined} />
          ) : (
            <View className="gap-2">
              {page.people.length ? (
                <Card>
                  {page.people.map((entry, index) => (
                    <PersonRow key={entry.id} person={entry} first={index === 0} />
                  ))}
                </Card>
              ) : null}
              {page.hidden > 0 ? <Text className="tabular px-4 text-footnote text-label-2">{hiddenPeopleNote(page.hidden, page.people.length > 0)}</Text> : null}
            </View>
          )
        }
      </QueryState>
    </Page>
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

function LogsScreen({ profileId, title, reviews }: { profileId: string; title: string; reviews?: boolean }) {
  const { userId } = useApp();
  const person = usePerson(profileId);
  const audience = sectionsAudience(profileId === userId, null);
  const diary = useProfileDiary(profileId, audience);
  const detail = useLogDetail(
    (entry) => !audience && entry.user_id === userId,
  );
  const masked = (entry: DiaryEntry) => (audience ? entry.spoiler : shouldHideReview(entry, userId));
  return (
    <>
      <Page profileId={profileId} title={title} person={person.data}>
        <QueryState
          query={diary}
          skeleton={<DiarySkeleton />}
          isEmpty={(page) => page.entries.length === 0}
          empty={<EmptyState icon="book-open" title={profileLabels.nothingHere} message={profileLabels.sharedOnly} />}
        >
          {(page) => (
            <View className="gap-6">
              {reviews ? <ReviewCards entries={page.entries.filter((entry) => entry.review)} onOpen={detail.show} masked={masked} /> : <DiaryMonths entries={page.entries} onOpen={detail.show} />}
              {page.hasMore ? (
                <View className="items-center">
                  <Button variant="gray" title={profileLabels.olderEntries} loading={diary.loadingMore} onPress={() => void diary.loadMore()} />
                </View>
              ) : null}
            </View>
          )}
        </QueryState>
      </Page>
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

export function ProfileListsScreen({ profileId }: { profileId: string }) {
  const { userId } = useApp();
  const person = usePerson(profileId);
  const lists = useProfileLists(profileId, sectionsAudience(profileId === userId, null));
  return (
    <Page profileId={profileId} title={profileSectionTitles.lists} person={person.data}>
      <QueryState
        query={lists}
        skeleton={
          <View className="gap-3">
            <ListCardSkeleton />
            <ListCardSkeleton />
            <ListCardSkeleton />
          </View>
        }
        isEmpty={(all) => all.length === 0}
        empty={<EmptyState icon="list-plus" title={profileLabels.noLists} message={profileLabels.sharedListsOnly} />}
      >
        {(all) => <ListGrid lists={all} />}
      </QueryState>
    </Page>
  );
}
