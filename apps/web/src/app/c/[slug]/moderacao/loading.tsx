import { RouteSkeleton } from "@/components/ui/skeleton";
import { FormPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <FormPageSkeleton label="Carregando a moderação" title="Moderação" />
    </RouteSkeleton>
  );
}
