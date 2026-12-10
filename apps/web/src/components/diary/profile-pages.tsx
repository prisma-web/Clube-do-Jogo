"use client";

import { useState } from "react";
import { BookOpen, ListPlus, UserRound, UsersRound } from "lucide-react";
import { PersonAvatar, PersonLink, profilePath } from "@/components/person-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage } from "@/lib/diary";
import { fetchDiaryPage, fetchFollowPeople, fetchPublicProfile, type FollowDirection, type FollowPeople, type PublicProfile, queryKeys } from "@clube-do-jogo/data";
import { ClosedProfileNotice } from "./closed-profile";
import { FollowButton } from "./follow-button";
import { ListCard, ListCardSkeleton, ListGrid, useLists } from "./lists";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { DiaryMonths } from "./parts";
import { SharedView, useProfileAudience } from "./profile-audience";
import { ReviewCards, useDiaryLogs } from "./profile-diary-sections";
import { personal, useDiary } from "./scope";

function usePerson(profileId: string) {
  const { supabase, isDemo } = useDiary();
  return useStaleQuery<PublicProfile | null>(
    queryKeys.diary.publicProfile(profileId),
    () => fetchPublicProfile(supabase, profileId),
    !isDemo,
  );
}

function Header({ profileId, title, person }: { profileId: string; title: string; person: PublicProfile | null | undefined }) {
  const { userId, isDemo } = useDiary();
  const back = profilePath(profileId, userId);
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
    return <EmptyState icon={<UserRound />} title="Perfil não encontrado" message="Este perfil não existe ou foi removido." />;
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
  const { supabase, userId, isDemo } = useDiary();
  const person = usePerson(profileId);
  const people = useStaleQuery<FollowPeople | null>(
    queryKeys.diary.people(profileId, direction),
    () => (isDemo ? Promise.resolve({ people: [], total: 0, hidden: 0 }) : fetchFollowPeople(supabase, profileId, direction)),
  );
  const self = profileId === userId;
  const name = person.data?.name || "Esta pessoa";
  return (
    <Page width="sm">
      <Header profileId={profileId} title={direction === "followers" ? "Seguidores" : "Seguindo"} person={person.data} />
      <ProfileContent person={person.data}>
        <QueryState query={people} skeleton={<PeopleSkeleton />}>
          {(page) =>
            !page || page.total === 0 ? (
              <EmptyState
                icon={<UsersRound />}
                title={
                  direction === "followers"
                    ? self
                      ? "Ninguém segue você ainda"
                      : `Ninguém segue ${name} ainda`
                    : self
                      ? "Você ainda não segue ninguém"
                      : `${name} ainda não segue ninguém`
                }
                message={self && direction === "following" ? "Encontre pessoas em Buscar › Pessoas." : undefined}
              />
            ) : (
              <div className="space-y-2">
                {page.people.length > 0 && (
                  <ul className="card divide-y divide-separator overflow-hidden">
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
                  <p className="px-4 text-footnote text-label-2">
                    {page.people.length ? "E mais" : "São"} <span className="tabular">{page.hidden}</span>{" "}
                    {page.hidden === 1 ? "pessoa cujo perfil você não vê" : "pessoas cujos perfis você não vê"}.
                  </p>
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
  const { supabase } = useDiary();
  const audience = useProfileAudience();
  const { show } = useToast();
  const person = usePerson(profileId);
  const diary = useDiaryLogs(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);
  const [loadingMore, setLoadingMore] = useState(false);

  async function loadMore() {
    if (!diary.data || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchDiaryPage(supabase, profileId, { offset: diary.data.entries.length }, audience);
      diary.setData((current) => {
        const known = new Set((current?.entries || []).map((entry) => entry.id));
        return { entries: [...(current?.entries || []), ...page.entries.filter((entry) => !known.has(entry.id))], hasMore: page.hasMore };
      });
    } catch (error) {
      show({ message: diaryErrorMessage(error, "Não foi possível carregar mais registros."), tone: "error" });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Page width="md">
      <Header profileId={profileId} title={title} person={person.data} />
      <ProfileContent person={person.data}>
        <QueryState
          query={diary}
          skeleton={<DiarySkeleton />}
          empty={<EmptyState icon={<BookOpen />} title="Nada por aqui" message="Só aparece o que a pessoa compartilha com você." />}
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
                  <Button variant="gray" loading={loadingMore} onClick={() => void loadMore()}>
                    Mostrar mais antigos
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
  return <LogsScreen profileId={profileId} title="Resenhas" reviews />;
});

export const ProfileListsScreen = shared(function ProfileListsScreen({ profileId }: { profileId: string }) {
  const person = usePerson(profileId);
  const lists = useLists(profileId);
  return (
    <Page width="lg">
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
          empty={<EmptyState icon={<ListPlus />} title="Nenhuma lista por aqui" message="Só aparecem as listas que a pessoa compartilha com você." />}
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
