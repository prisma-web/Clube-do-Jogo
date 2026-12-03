"use client";

import { UsersRound } from "lucide-react";
import type { CommunityPerson } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { CommunityPeople, CommunityPeopleSkeleton } from "./community-results";
import { PagedResults } from "./paged-results";
import { usePagedQuery } from "./use-paged-query";

export function PeopleResults({ search }: { search: string }) {
  const { dataClient, isDemo } = useApp();
  const query = usePagedQuery<CommunityPerson>(`search-people:${search}`, async (offset) =>
    isDemo ? { items: [], hasMore: false } : dataClient.explore.searchPeople({ search, offset }),
  );
  return (
    <div className="min-h-[60svh]">
      <PagedResults
        query={query}
        errorTitle="Não foi possível carregar as pessoas"
        skeleton={<CommunityPeopleSkeleton />}
        empty={
          <EmptyState
            icon={<UsersRound />}
            title="Ninguém encontrado"
            message={search ? "Confira o nome e tente de novo." : "Pessoas com perfil público aparecem aqui."}
          />
        }
      >
        {(people) => <CommunityPeople people={people} />}
      </PagedResults>
    </div>
  );
}
