import { ListPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return <ListPageSkeleton label="Carregando registros" title="Registros" rows={4} />;
}
