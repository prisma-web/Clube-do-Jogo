"use client";

import { useState } from "react";
import { UsersRound } from "lucide-react";
import { useFollowGraph, usePeopleSearch, useSuggestedPeople } from "@clube-do-jogo/client";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { CommunityPeople, CommunityPeopleSkeleton } from "./community-results";
import { PagedResults } from "./paged-results";

const ERROR_TITLE = "Não foi possível carregar as pessoas";

function SuggestedPeople() {
  const graph = useFollowGraph();
  const [followedBefore] = useState(() => new Set(graph.data && [...graph.data.following, ...graph.data.requested]));
  const query = useSuggestedPeople();
  const items = query.data?.filter((person) => !followedBefore.has(person.id));
  return (
    <PagedResults
      query={{ ...query, items }}
      errorTitle={ERROR_TITLE}
      skeleton={<CommunityPeopleSkeleton />}
      empty={<EmptyState icon={<UsersRound />} title="Nenhuma sugestão agora" message="Busque pelo nome para encontrar alguém." />}
    >
      {(people) => (
        <section className="space-y-3">
          <SectionHeader title={query.title} />
          <CommunityPeople people={people} />
        </section>
      )}
    </PagedResults>
  );
}

function PeopleFound({ search }: { search: string }) {
  const query = usePeopleSearch(search);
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
