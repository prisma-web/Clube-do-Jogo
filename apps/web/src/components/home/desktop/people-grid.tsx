"use client";

import { personDetail, type CommunityPerson } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { FollowButton } from "@/components/diary/follow-button";
import { profileHref } from "@/components/diary/parts";
import { usePersonWarmup } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";

export function PeopleGrid({ people }: { people: readonly CommunityPerson[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-x-10 gap-y-1">
      {people.map((person) => (
        <PersonLine key={person.id} person={person} />
      ))}
    </ul>
  );
}

export function PersonLine({ person }: { person: CommunityPerson }) {
  const { user } = useAppPick("user");
  const warm = usePersonWarmup();
  const detail = personDetail(person);
  return (
    <li className="flex min-w-0 items-center gap-3 py-2">
      <Link href={profileHref(person.id)} onPointerDown={() => warm(person)} className="group flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="size-10" />
        <span className="min-w-0">
          <span className="block truncate text-subhead font-semibold text-label group-hover:underline">{person.name}</span>
          {detail && <span className="block truncate text-footnote text-label-2">{detail}</span>}
        </span>
      </Link>
      {user && <FollowButton userId={person.id} name={person.name} locked={person.profile_locked} size="sm" className="bg-fill-3 text-label shadow-none hover:bg-fill-2" />}
    </li>
  );
}
