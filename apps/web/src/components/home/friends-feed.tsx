"use client";

import { useExploreFriends } from "@clube-do-jogo/client";
import { UserRoundPlus, UsersRound } from "lucide-react";
import { friendSections, friendsEmptyState } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/ui/query-state";
import { FeedSections } from "./feed-sections";
import { SectionsSkeleton } from "./sections";

export function FriendsFeed() {
  const { user } = useAppPick("user");
  const query = useExploreFriends();
  return (
    <QueryState query={query} skeleton={<SectionsSkeleton />}>
      {(data) => {
        const sections = friendSections(data);
        if (sections.length) return <FeedSections sections={sections} viewerId={user?.id ?? null} />;
        const empty = friendsEmptyState(Boolean(data.friends));
        return (
          <EmptyState
            icon={data.friends ? <UsersRound /> : <UserRoundPlus />}
            title={empty.title}
            message={empty.message}
            action={<ButtonLink href={empty.href}>{empty.action}</ButtonLink>}
          />
        );
      }}
    </QueryState>
  );
}
