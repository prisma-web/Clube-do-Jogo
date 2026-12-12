import { FormPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return <FormPageSkeleton label="Carregando os ajustes" title="Ajustes do clube" sections={3} />;
}
