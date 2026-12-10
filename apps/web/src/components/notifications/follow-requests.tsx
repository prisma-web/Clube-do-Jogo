"use client";

import { answerFollowRequest, fetchFollowRequests, removeFollower, type FollowRequest, queryKeys, queryInvalidations } from "@clube-do-jogo/data";
import { followerRemovedLabel, followRequestLabels } from "@clube-do-jogo/domain";
import { personal, useDiary } from "@/components/diary/scope";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { refreshNotificationBadges } from "@/hooks/use-notification-badges";
import { invalidateStaleQueries, useStaleQuery } from "@/hooks/use-stale-query";
import { diaryErrorMessage } from "@/lib/diary";

export function useFollowRequests(revision?: unknown) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<FollowRequest[]>(
    queryKeys.diary.followRequests,
    () => fetchFollowRequests(supabase),
    Boolean(userId) && !isDemo,
    { staleTime: 0, revision },
  );
}

export const FollowRequests = personal(function FollowRequests({ revision, onAnswered }: { revision: unknown; onAnswered: () => void }) {
  const { supabase } = useDiary();
  const { show } = useToast();
  const requests = useFollowRequests(revision);

  async function answer(person: FollowRequest, accept: boolean) {
    requests.setData((current) => (current ?? []).filter((item) => item.id !== person.id));
    const settle = async (save: Promise<void>, message: string, undo?: () => void) => {
      try {
        await save;
        show({ message, undo });
      } catch (error) {
        show({ message: diaryErrorMessage(error), tone: "error" });
      }
      queryInvalidations.afterFollowRequestAnswered().forEach(invalidateStaleQueries);
      refreshNotificationBadges();
      onAnswered();
      void requests.refresh();
    };
    await (accept
      ? settle(answerFollowRequest(supabase, person.id, true), followRequestLabels.accepted, () =>
          void settle(removeFollower(supabase, person.id), followerRemovedLabel(person.name)),
        )
      : settle(answerFollowRequest(supabase, person.id, false), followRequestLabels.refused));
  }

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
});
