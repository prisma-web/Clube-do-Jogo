"use client";

import { personDetail, type CommunityList, type CommunityPerson } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { FollowButton } from "@/components/diary/follow-button";
import { ListCard, ListCardSkeleton, ListGrid } from "@/components/diary/lists";
import { PeopleGrid } from "@/components/home/desktop/people-grid";
import { ListTiles, ListTilesSkeleton } from "@/components/home/desktop/list-tiles";
import { useProfileLink } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useDesktop } from "@/hooks/use-desktop";
import type { ListSummary } from "@clube-do-jogo/data";

function listSummary({ list, user, created_at }: CommunityList): ListSummary {
  return {
    ...list,
    owner_id: user.id,
    created_at,
    updated_at: created_at,
    covers: list.covers.map(({ game_id, title, image_url }) => ({ id: game_id, title, image_url })),
  };
}

export function CommunityLists({ lists }: { lists: readonly CommunityList[] }) {
  const desktop = useDesktop();
  if (desktop) return <ListTiles lists={lists} />;
  return (
    <ListGrid>
      {lists.map((item) => (
        <ListCard key={item.id} list={listSummary(item)} owner={item.user.name} />
      ))}
    </ListGrid>
  );
}

export function CommunityListsSkeleton({ count = 6 }: { count?: number }) {
  const desktop = useDesktop();
  if (desktop) return <ListTilesSkeleton />;
  return (
    <ListGrid>
      {Array.from({ length: count }, (_, index) => (
        <ListCardSkeleton key={index} />
      ))}
    </ListGrid>
  );
}

function PersonRow({ person }: { person: CommunityPerson }) {
  const { user } = useAppPick("user");
  const href = useProfileLink(person.id);
  const detail = personDetail(person);
  return (
    <li className="flex min-h-16 items-center gap-3 pr-4 transition-colors hover:bg-fill-4">
      <Link href={href} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pl-4">
        <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="size-11 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body text-label">{person.name}</span>
          {detail && <span className="block truncate text-footnote text-label-2">{detail}</span>}
        </span>
      </Link>
      {user && <FollowButton userId={person.id} name={person.name} locked={person.profile_locked} size="sm" />}
    </li>
  );
}

export function CommunityPeople({ people }: { people: readonly CommunityPerson[] }) {
  const desktop = useDesktop();
  if (desktop) return <PeopleGrid people={people} />;
  return (
    <ul className="card divide-y divide-separator overflow-hidden">
      {people.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}
    </ul>
  );
}

export function CommunityPeopleSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul aria-hidden className="card divide-y divide-separator overflow-hidden min-[900px]:grid min-[900px]:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] min-[900px]:gap-x-10 min-[900px]:divide-y-0 min-[900px]:bg-transparent min-[900px]:shadow-none">
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="flex min-h-16 items-center gap-3 px-4 py-2">
          <Skeleton className="size-11 rounded-full" />
          <Skeleton className="h-4 w-2/5" />
        </li>
      ))}
    </ul>
  );
}
