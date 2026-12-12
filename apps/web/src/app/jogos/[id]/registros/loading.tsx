import { RouteSkeleton } from "@/components/ui/skeleton";
import { ListPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ListPageSkeleton label="Carregando registros" title="Registros" rows={4} />
    </RouteSkeleton>
  );
}
