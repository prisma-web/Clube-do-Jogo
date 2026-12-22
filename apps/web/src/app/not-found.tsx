import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";

export default function NotFound() {
  return (
    <Page>
      <EmptyState
        icon={<SearchX />}
        title="Página não encontrada"
        message="O endereço pode ter mudado ou a página não existe mais."
        action={<ButtonLink href="/inicio">Ir para o início</ButtonLink>}
      />
    </Page>
  );
}
