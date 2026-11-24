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
import {
  diaryErrorMessage,
  diaryKeys,
  fetchDiaryPage,
  fetchFollowPeople,
  fetchPersonCard,
  groupByMonth,
  type FollowDirection,
  type FollowPeople,
} from "@/lib/diary";
import type { PersonCard } from "@clube-do-jogo/domain";
import { FollowButton } from "./follow-button";
import { ListCard, ListCardSkeleton, ListGrid, useLists } from "./lists";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { DiaryRow } from "./parts";
import { useDiaryLogs } from "./profile-diary-sections";
import { personal, useDiary } from "./scope";

/**
 * The sub-pages of a profile (Letterboxd's Diary, Lists, Followers, Following): everything the reader
 * may see of that part of the person's account, under a header that names the person and leads back.
 */

/** The person a sub-page belongs to (name for the header), or null when the reader may not see them. */
function usePerson(profileId: string) {
  const { supabase, isDemo } = useDiary();
  return useStaleQuery<PersonCard | null>(
    `profile:card:${profileId}`,
    () => (isDemo ? Promise.resolve({ id: profileId, name: "Membro", avatar_url: null }) : fetchPersonCard(supabase, profileId)),
  );
}

function Header({ profileId, title, person }: { profileId: string; title: string; person: PersonCard | null | undefined }) {
  const { userId } = useDiary();
  const back = profilePath(profileId, userId);
  return (
    <PageHeader
      back={back}
      backLabel="Perfil"
      title={title}
      subtitle={
        person ? (
          <PersonLink person={person} className="font-medium text-label-2">
            {person.id === userId ? "Você" : person.name}
          </PersonLink>
        ) : person === undefined ? (
          // Inside the header's <p>: a span, not the block Skeleton.
          <span aria-hidden className="ui-skeleton inline-block h-4 w-32 rounded-control bg-fill-3 align-middle" />
        ) : null
      }
    />
  );
}

function Unavailable() {
  return (
    <EmptyState
      icon={<UserRound />}
      title="Perfil não disponível"
      message="Você vê o perfil de quem participa de um clube com você, de quem você segue ou de quem publica algo."
    />
  );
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

/** Followers or following of a person, each with Seguir (Letterboxd's Network pages). */
export const ProfilePeopleScreen = personal(function ProfilePeopleScreen({ profileId, direction }: { profileId: string; direction: FollowDirection }) {
  const { supabase, userId, isDemo } = useDiary();
  const person = usePerson(profileId);
  const people = useStaleQuery<FollowPeople | null>(
    diaryKeys.people(profileId, direction),
    () => (isDemo ? Promise.resolve({ people: [], total: 0, hidden: 0 }) : fetchFollowPeople(supabase, profileId, direction)),
  );
  const self = profileId === userId;
  const name = person.data?.name || "Esta pessoa";
  return (
    <Page width="sm">
      <Header profileId={profileId} title={direction === "followers" ? "Seguidores" : "Seguindo"} person={person.data} />
      <QueryState query={people} skeleton={<PeopleSkeleton />}>
        {(page) =>
          !page ? (
            <Unavailable />
          ) : page.total === 0 ? (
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
              message={self && direction === "following" ? "Em Atividade › Amigos há sugestões das pessoas dos seus clubes." : undefined}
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
                      {!entry.is_self && <FollowButton userId={entry.id} name={entry.name} size="sm" />}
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

/** Someone's whole diary as the reader may see it, by month, with "Mostrar mais antigos". */
export const ProfileDiaryScreen = personal(function ProfileDiaryScreen({ profileId }: { profileId: string }) {
  const { supabase } = useDiary();
  const { show } = useToast();
  const person = usePerson(profileId);
  const diary = useDiaryLogs(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);
  const [loadingMore, setLoadingMore] = useState(false);

  async function loadMore() {
    if (!diary.data || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchDiaryPage(supabase, profileId, { offset: diary.data.entries.length });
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
      <Header profileId={profileId} title="Diário" person={person.data} />
      {person.data === null ? (
        <Unavailable />
      ) : (
        <QueryState
          query={diary}
          skeleton={<DiarySkeleton />}
          empty={<EmptyState icon={<BookOpen />} title="Nenhum registro por aqui" message="Só aparecem os registros que a pessoa compartilha com você." />}
        >
          {(page) => (
            <div className="space-y-6">
              {groupByMonth(page.entries).map((month) => (
                <section key={month.key} aria-label={month.label}>
                  <div className="mb-1.5 flex items-end justify-between gap-3 px-4">
                    <h2 className="text-footnote font-medium uppercase tracking-wide text-label-2">{month.label}</h2>
                    <span className="tabular text-footnote text-label-2">
                      {month.entries.length} {month.entries.length === 1 ? "registro" : "registros"}
                    </span>
                  </div>
                  <ul className="card divide-y divide-separator overflow-hidden">
                    {month.entries.map((entry) => (
                      <DiaryRow key={entry.id} entry={entry} onOpen={() => detail.show(entry)} />
                    ))}
                  </ul>
                </section>
              ))}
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
      )}
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={person.data?.name} />
    </Page>
  );
});

/** Every list of someone the reader may see. */
export const ProfileListsScreen = personal(function ProfileListsScreen({ profileId }: { profileId: string }) {
  const person = usePerson(profileId);
  const lists = useLists(profileId);
  return (
    <Page width="lg">
      <Header profileId={profileId} title="Listas" person={person.data} />
      {person.data === null ? (
        <Unavailable />
      ) : (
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
      )}
    </Page>
  );
});
