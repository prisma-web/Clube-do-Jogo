import { RouteSkeleton } from "@/components/ui/skeleton";
import { ListDetailSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ListDetailSkeleton />
    </RouteSkeleton>
  );
}
