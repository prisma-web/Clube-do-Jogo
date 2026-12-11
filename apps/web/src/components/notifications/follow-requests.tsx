"use client";

import { useAnswerFollowRequest, useFollowRequests } from "@clube-do-jogo/client";
import { followRequestLabels } from "@clube-do-jogo/domain";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Button } from "@/components/ui/button";

export function FollowRequests() {
  const requests = useFollowRequests();
  const answer = useAnswerFollowRequest();

  if (!requests.data?.length) return null;
  return (
    <section aria-label={followRequestLabels.title}>
      <h2 className="list-title mb-1.5 px-3">{followRequestLabels.title}</h2>
      <ul className="card divide-y divide-separator overflow-hidden">
        {requests.data.map((person) => (
          <li key={person.id} className="flex min-h-[4.25rem] gap-3 px-3 py-2.5">
            <PersonAvatar person={person} decorative avatarClassName="size-11" />
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <span className="min-w-0 flex-1">
                <PersonLink person={person} className="block truncate text-callout font-medium text-label">
                  {person.name}
                </PersonLink>
                {person.bio && <span className="block truncate text-footnote text-label-2">{person.bio}</span>}
              </span>
              <span className="grid shrink-0 grid-cols-2 gap-2">
                <Button size="sm" variant="gray" aria-label={`${followRequestLabels.refuse} pedido de ${person.name}`} onClick={() => void answer(person, false)}>
                  {followRequestLabels.refuse}
                </Button>
                <Button size="sm" aria-label={`${followRequestLabels.accept} pedido de ${person.name}`} onClick={() => void answer(person, true)}>
                  {followRequestLabels.accept}
                </Button>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
