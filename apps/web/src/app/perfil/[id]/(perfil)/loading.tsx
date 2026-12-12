import { ProfileSkeleton } from "@/components/diary/profile-skeleton";
import { RouteSkeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ProfileSkeleton />
    </RouteSkeleton>
  );
}
