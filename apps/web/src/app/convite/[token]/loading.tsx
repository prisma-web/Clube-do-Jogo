import { RouteSkeleton } from "@/components/ui/skeleton";
import { InviteSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <InviteSkeleton />
    </RouteSkeleton>
  );
}
