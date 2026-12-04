"use client";

import { Lock, UserRound } from "lucide-react";
import { lockedProfileLabels } from "@clube-do-jogo/domain";
import { EmptyState } from "@/components/ui/empty-state";
import { FollowButton, useFollowGraph } from "./follow-button";
import { personal } from "./scope";

export const ClosedProfileNotice = personal(function ClosedProfileNotice({ profileId, name, locked }: { profileId: string; name: string; locked: boolean }) {
  const graph = useFollowGraph();
  if (!locked)
    return <EmptyState compact icon={<UserRound />} title={lockedProfileLabels.unavailableTitle} message={lockedProfileLabels.unavailable} />;
  return (
    <EmptyState
      compact
      icon={<Lock />}
      title={lockedProfileLabels.title}
      message={graph.data?.requested.includes(profileId) ? lockedProfileLabels.requested : lockedProfileLabels.message}
      action={<FollowButton userId={profileId} name={name} locked />}
    />
  );
});
