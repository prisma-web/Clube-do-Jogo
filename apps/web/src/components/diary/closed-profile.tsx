"use client";

import { Lock, UserRound } from "lucide-react";
import { lockedProfileLabels } from "@clube-do-jogo/domain";
import { EmptyState } from "@/components/ui/empty-state";
import { FollowButton } from "./follow-button";

export function ClosedProfileNotice({ profileId, name, locked }: { profileId: string; name: string; locked: boolean }) {
  if (!locked)
    return <EmptyState compact icon={<UserRound />} title={lockedProfileLabels.unavailableTitle} message={lockedProfileLabels.unavailable} />;
  return (
    <EmptyState
      compact
      icon={<Lock />}
      title={lockedProfileLabels.title}
      message={lockedProfileLabels.message}
      action={<FollowButton userId={profileId} name={name} locked />}
    />
  );
}
