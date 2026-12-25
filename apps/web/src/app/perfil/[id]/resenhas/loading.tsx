import { RouteSkeleton } from "@/components/ui/skeleton";
import { LogsPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <LogsPageSkeleton label="Carregando análises" title="Análises" />
    </RouteSkeleton>
  );
}
