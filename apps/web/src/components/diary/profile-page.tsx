"use client";

import { useAppPick } from "@/components/app-provider";
import { WithRouteLink } from "@/components/link-target";
import { ProfileView } from "@/components/profile-view";
import { ProfileSkeleton } from "@/components/diary/profile-skeleton";
import { RouteSkeleton } from "@/components/ui/skeleton";

export default function PublicProfilePage() {
  const { user } = useAppPick("user");
  return <WithRouteLink
      kind="perfil"
      fallback={
        <RouteSkeleton>
          <ProfileSkeleton />
        </RouteSkeleton>
      }
    >{(id) => <ProfileView profileId={id} own={user?.id === id} />}</WithRouteLink>;
}
