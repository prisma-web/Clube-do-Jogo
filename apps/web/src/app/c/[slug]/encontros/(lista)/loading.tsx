import { ListPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return <ListPageSkeleton label="Carregando encontros" title="Encontros" rows={3} />;
}
