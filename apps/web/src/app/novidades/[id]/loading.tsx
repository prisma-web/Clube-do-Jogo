import { RouteSkeleton } from "@/components/ui/skeleton";
import { DetailPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <DetailPageSkeleton label="Carregando a novidade" title="Novidade" />
    </RouteSkeleton>
  );
}
