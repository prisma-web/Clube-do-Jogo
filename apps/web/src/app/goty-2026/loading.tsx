import { RouteSkeleton } from "@/components/ui/skeleton";
import { GotySkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <GotySkeleton />
    </RouteSkeleton>
  );
}
