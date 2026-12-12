import { RouteSkeleton } from "@/components/ui/skeleton";
import { NotesPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <NotesPageSkeleton />
    </RouteSkeleton>
  );
}
