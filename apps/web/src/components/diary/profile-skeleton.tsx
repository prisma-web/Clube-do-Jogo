"use client";

import { useParams } from "next/navigation";
import { personPreview, type PersonPreview } from "@clube-do-jogo/client";
import { profileDisplayName, profileLabels } from "@clube-do-jogo/domain";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { profileAvatarClass, ProfileIdentity } from "./profile-identity";

export function ProfileSkeleton({ known }: { known?: Omit<PersonPreview, "id"> | null }) {
  const { id } = useParams<{ id?: string }>();
  const person = known ?? (id ? personPreview(id) : null);
  return (
    <div className="mx-auto w-full max-w-3xl" aria-label={profileLabels.loadingProfile}>
      <Skeleton className="-mx-4 -mt-[calc(0.75rem+var(--page-header-safe,0px))] h-[clamp(9rem,calc(22*var(--svh)),13rem)] rounded-none sm:-mx-8 sm:h-56 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64 min-[900px]:rounded-t-card" />
      <div className="relative -mt-11 sm:-mt-14">
        {person ? (
          <div data-preview className="visible">
            <ProfileIdentity
              avatar={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className={profileAvatarClass} />}
              name={profileDisplayName(person.name)}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <Skeleton className="size-[5.5rem] rounded-full ring-4 ring-[var(--bg)] sm:size-28" />
            <Skeleton className="mt-2 h-7 w-44 sm:h-8 sm:w-52" />
          </div>
        )}
        <div className="mt-2 min-h-[3.25rem]" />
      </div>
      <div className="mt-3 sm:mt-5">
        <FavoritesShowcaseSkeleton />
      </div>
    </div>
  );
}
