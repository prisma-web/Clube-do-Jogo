import { RouteSkeleton } from "@/components/ui/skeleton";
import { CardGridPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <CardGridPageSkeleton label="Carregando listas" title="Listas" />
    </RouteSkeleton>
  );
}
