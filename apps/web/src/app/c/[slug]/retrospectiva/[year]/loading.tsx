import { RouteSkeleton } from "@/components/ui/skeleton";
import { RetrospectiveSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <RetrospectiveSkeleton />
    </RouteSkeleton>
  );
}
