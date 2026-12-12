import { RouteSkeleton } from "@/components/ui/skeleton";
import { ClubHomeSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ClubHomeSkeleton />
    </RouteSkeleton>
  );
}
