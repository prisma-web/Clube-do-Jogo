import { RouteSkeleton } from "@/components/ui/skeleton";
import { ListPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ListPageSkeleton label="Carregando convites" title="Convites" width="md" rows={3} />
    </RouteSkeleton>
  );
}
