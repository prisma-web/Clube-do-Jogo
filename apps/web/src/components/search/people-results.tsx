"use client";

import { useState } from "react";
import { UsersRound } from "lucide-react";
import { ACTIVE_PEOPLE, PEOPLE_SUGGESTIONS, type CommunityPerson } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useFollowGraph } from "@/components/diary/follow-button";
import { personal, useDiary } from "@/components/diary/scope";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { CommunityPeople, CommunityPeopleSkeleton } from "./community-results";
import { PagedResults } from "./paged-results";
import { usePagedQuery } from "./use-paged-query";
import { queryKeys } from "@clube-do-jogo/data";

const ERROR_TITLE = "Não foi possível carregar as pessoas";

const SuggestedPeople = personal(function SuggestedPeople() {
  const { dataClient } = useApp();
  const { userId, isDemo } = useDiary();
  const graph = useFollowGraph();
  const [followedBefore] = useState(() => new Set(graph.data && [...graph.data.following, ...graph.data.requested]));
  const { title, limit } = userId ? PEOPLE_SUGGESTIONS : ACTIVE_PEOPLE;
  const query = usePagedQuery<CommunityPerson>(queryKeys.suggestedPeople, async () => {
    if (isDemo) return { items: [], hasMore: false };
    const { items } = await dataClient.explore.searchPeople({ sort: userId ? "suggested" : "active", limit });
    return { items, hasMore: false };
  });
  const items = query.items?.filter((person) => !followedBefore.has(person.id));
  return (
    <PagedResults
      query={{ ...query, items }}
      errorTitle={ERROR_TITLE}
      skeleton={<CommunityPeopleSkeleton />}
      empty={<EmptyState icon={<UsersRound />} title="Nenhuma sugestão agora" message="Busque pelo nome para encontrar alguém." />}
    >
      {(people) => (
        <section className="space-y-3">
          <SectionHeader title={title} />
          <CommunityPeople people={people} />
        </section>
      )}
    </PagedResults>
  );
});

function PeopleFound({ search }: { search: string }) {
  const { dataClient, isDemo } = useApp();
  const query = usePagedQuery<CommunityPerson>(queryKeys.searchPeople(search), async (offset) =>
    isDemo ? { items: [], hasMore: false } : dataClient.explore.searchPeople({ search, offset }),
  );
  return (
    <PagedResults
      query={query}
      errorTitle={ERROR_TITLE}
      skeleton={<CommunityPeopleSkeleton />}
      empty={<EmptyState icon={<UsersRound />} title="Ninguém encontrado" message="Confira o nome e tente de novo." />}
    >
      {(people) => <CommunityPeople people={people} />}
    </PagedResults>
  );
}

export function PeopleResults({ search }: { search: string }) {
  return <div className="min-h-[60svh]">{search ? <PeopleFound search={search} /> : <SuggestedPeople />}</div>;
}
