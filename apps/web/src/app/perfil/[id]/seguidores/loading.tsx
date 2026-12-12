import { RouteSkeleton } from "@/components/ui/skeleton";
import { PeoplePageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <PeoplePageSkeleton label="Carregando pessoas" title="Seguidores" />
    </RouteSkeleton>
  );
}
