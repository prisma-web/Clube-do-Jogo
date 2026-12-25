"use client";

import { useRouteLink } from "@/components/link-target";
import { personPreview, type PersonPreview } from "@clube-do-jogo/client";
import { profileDisplayName, profileLabels } from "@clube-do-jogo/domain";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { cn } from "@/lib/utils";
import { IDENTITY_OVER_BAND } from "./profile-backdrop";
import { profileAvatarClass, ProfileIdentity } from "./profile-identity";

export function ProfileSkeleton({ known }: { known?: Omit<PersonPreview, "id"> | null }) {
  const { id } = useRouteLink("perfil");
  const person = known ?? (id ? personPreview(id) : null);
  return (
    <div className="mx-auto w-full max-w-3xl min-[900px]:max-w-none" aria-label={profileLabels.loadingProfile}>
      <Skeleton className="-mx-4 -mt-[calc(0.75rem+var(--page-header-safe,0px))] h-[clamp(9rem,calc(22*var(--svh)),13rem)] rounded-none sm:-mx-8 sm:h-56 page-bleed min-[900px]:h-[clamp(18rem,27vw,35rem)]! min-[900px]:[mask-image:linear-gradient(#000_60%,transparent)]" />
      <div className={cn("relative", IDENTITY_OVER_BAND)}>
        {person ? (
          <div data-preview className="visible">
            <ProfileIdentity
              avatar={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} width={176} className={profileAvatarClass} />}
              name={profileDisplayName(person.name)}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <Skeleton className="size-[5.5rem] rounded-full ring-4 ring-[var(--bg)] sm:size-28 min-[900px]:size-44!" />
            <Skeleton className="mt-2 h-7 w-44 sm:h-8 sm:w-52 min-[900px]:mt-4 min-[900px]:h-12! min-[900px]:w-72!" />
          </div>
        )}
        <div className="mt-2 min-h-[3.25rem]" />
      </div>
      <div className="mt-3 sm:mt-5 min-[900px]:mt-[7.25rem]!">
        <FavoritesShowcaseSkeleton />
      </div>
    </div>
  );
}
