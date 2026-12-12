import { RouteSkeleton } from "@/components/ui/skeleton";
import { FormPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <FormPageSkeleton label="Carregando o premium" title="Premium do clube" width="md" />
    </RouteSkeleton>
  );
}
