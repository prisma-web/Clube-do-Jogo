import { RouteSkeleton } from "@/components/ui/skeleton";
import { ListPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ListPageSkeleton label="Carregando encontros" title="Encontros" rows={3} />
    </RouteSkeleton>
  );
}
