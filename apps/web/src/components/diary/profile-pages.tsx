"use client";

import { BookOpen, ListPlus, UserRound, UsersRound } from "lucide-react";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useClientSession, useFollowPeople, usePublicProfile } from "@clube-do-jogo/client";
import type { FollowDirection, PublicProfile } from "@clube-do-jogo/data";
import { hiddenPeopleNote, peopleEmptyTitle, profileLabels, profilePath } from "@clube-do-jogo/domain";
import { ClosedProfileNotice } from "./closed-profile";
import { FollowButton } from "./follow-button";
import { ListCard, ListCardSkeleton, ListGrid, useLists } from "./lists";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { DiaryMonths } from "./parts";
import { SharedView } from "./profile-audience";
import { PROFILE_COLUMN } from "./profile-width";
import { ReviewCards, useDiaryLogs } from "./profile-diary-sections";
import { personal } from "./scope";

function usePerson(profileId: string) {
  return usePublicProfile(profileId);
}

function Header({ profileId, title, person }: { profileId: string; title: string; person: PublicProfile | null | undefined }) {
  const { userId, isDemo } = useClientSession();
  const back = profilePath({ id: profileId, slug: person?.slug }, userId);
  return (
    <PageHeader
      back={back}
      backLabel="Perfil"
      title={title}
      subtitle={
        person ? (
          <PersonLink person={person} className="font-medium text-label-2">
            {person.id === userId ? "Você" : person.name || "Membro"}
          </PersonLink>
        ) : person === undefined && !isDemo ? (
          <span aria-hidden className="ui-skeleton inline-block h-4 w-32 rounded-control bg-fill-3 align-middle" />
        ) : null
      }
    />
  );
}

function ProfileContent({ person, children }: { person: PublicProfile | null | undefined; children: React.ReactNode }) {
  if (person === null)
    return <EmptyState icon={<UserRound />} title={profileLabels.notFoundTitle} message={profileLabels.notFoundMessage} />;
  if (person?.can_view === false)
    return <ClosedProfileNotice profileId={person.id} name={person.name || "Membro"} locked={person.profile_locked === true} />;
  return children;
}

function PeopleSkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-busy="true" aria-label="Carregando pessoas">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex min-h-[4rem] items-center gap-3 px-4 py-2">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export const ProfilePeopleScreen = personal(function ProfilePeopleScreen({ profileId, direction }: { profileId: string; direction: FollowDirection }) {
  const { userId } = useClientSession();
  const person = usePerson(profileId);
  const people = useFollowPeople(profileId, direction);
  const self = profileId === userId;
  const name = person.data?.name || profileLabels.someone;
  return (
    <Page width="sm" className={PROFILE_COLUMN}>
      <Header profileId={profileId} title={direction === "followers" ? "Seguidores" : "Seguindo"} person={person.data} />
      <ProfileContent person={person.data}>
        <QueryState query={people} skeleton={<PeopleSkeleton />}>
          {(page) =>
            !page || page.total === 0 ? (
              <EmptyState
                icon={<UsersRound />}
                title={peopleEmptyTitle(direction, self, name)}
                message={self && direction === "following" ? profileLabels.findPeople : undefined}
              />
            ) : (
              <div className="space-y-2">
                {page.people.length > 0 && (
                  <ul className="people-grid card bare-card divide-y divide-separator overflow-hidden">
                    {page.people.map((entry) => (
                      <li key={entry.id} className="flex min-h-[4rem] items-center gap-3 px-4 py-2">
                        <PersonAvatar person={entry} decorative avatarClassName="size-10" />
                        <span className="min-w-0 flex-1">
                          <PersonLink person={entry} className="block truncate text-body text-label">
                            {entry.is_self ? "Você" : entry.name}
                          </PersonLink>
                          {entry.bio && <span className="block truncate text-footnote text-label-2">{entry.bio}</span>}
                        </span>
                        {!entry.is_self && <FollowButton userId={entry.id} name={entry.name} locked={entry.profile_locked} size="sm" />}
                      </li>
                    ))}
                  </ul>
                )}
                {page.hidden > 0 && (
                  <p className="tabular px-4 text-footnote text-label-2">{hiddenPeopleNote(page.hidden, page.people.length > 0)}</p>
                )}
              </div>
            )
          }
        </QueryState>
      </ProfileContent>
    </Page>
  );
});

function DiarySkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-busy="true" aria-label="Carregando diário">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex min-h-[4.25rem] items-center gap-3 px-4 py-2">
          <Skeleton className="h-10 w-9" />
          <Skeleton className="aspect-[3/4] w-11 rounded-[8px]" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}

function shared<P extends { profileId: string }>(Screen: React.ComponentType<P>) {
  return personal(function SharedScreen(props: P) {
    return (
      <SharedView profileId={props.profileId}>
        <Screen {...props} />
      </SharedView>
    );
  });
}

function LogsScreen({ profileId, title, reviews }: { profileId: string; title: string; reviews?: boolean }) {
  const person = usePerson(profileId);
  const diary = useDiaryLogs(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);

  return (
    <Page width="md" className={PROFILE_COLUMN}>
      <Header profileId={profileId} title={title} person={person.data} />
      <ProfileContent person={person.data}>
        <QueryState
          query={diary}
          skeleton={<DiarySkeleton />}
          isEmpty={(page) => page.entries.length === 0}
          empty={<EmptyState icon={<BookOpen />} title={profileLabels.nothingHere} message={profileLabels.sharedOnly} />}
        >
          {(page) => (
            <div className="space-y-6">
              {reviews ? (
                <ReviewCards entries={page.entries.filter((entry) => entry.review)} onOpen={detail.show} />
              ) : (
                <DiaryMonths entries={page.entries} onOpen={detail.show} />
              )}
              {page.hasMore && (
                <div className="flex justify-center">
                  <Button variant="gray" loading={diary.loadingMore} onClick={() => void diary.loadMore()}>
                    {profileLabels.olderEntries}
                  </Button>
                </div>
              )}
            </div>
          )}
        </QueryState>
      </ProfileContent>
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={person.data?.name || undefined} />
    </Page>
  );
}

export const ProfileDiaryScreen = shared(function ProfileDiaryScreen({ profileId }: { profileId: string }) {
  return <LogsScreen profileId={profileId} title="Últimos jogos" />;
});

export const ProfileReviewsScreen = shared(function ProfileReviewsScreen({ profileId }: { profileId: string }) {
  return <LogsScreen profileId={profileId} title="Análises" reviews />;
});

export const ProfileListsScreen = shared(function ProfileListsScreen({ profileId }: { profileId: string }) {
  const person = usePerson(profileId);
  const lists = useLists(profileId);
  return (
    <Page width="lg" className={PROFILE_COLUMN}>
      <Header profileId={profileId} title="Listas" person={person.data} />
      <ProfileContent person={person.data}>
        <QueryState
          query={lists}
          skeleton={
            <ListGrid>
              <ListCardSkeleton />
              <ListCardSkeleton />
            </ListGrid>
          }
          isEmpty={(all) => all.length === 0}
          empty={<EmptyState icon={<ListPlus />} title={profileLabels.noLists} message={profileLabels.sharedListsOnly} />}
        >
          {(all) => (
            <ListGrid>
              {all.map((list) => (
                <ListCard key={list.id} list={list} />
              ))}
            </ListGrid>
          )}
        </QueryState>
      </ProfileContent>
    </Page>
  );
});
