import { ListPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return <ListPageSkeleton label="Carregando convites" title="Convites" width="md" rows={3} />;
}
