import { RouteSkeleton } from "@/components/ui/skeleton";
import { ConversationPageSkeleton } from "@/components/ui/route-skeletons";

export default function Loading() {
  return (
    <RouteSkeleton>
      <ConversationPageSkeleton label="Carregando a conversa" title="Conversa" />
    </RouteSkeleton>
  );
}
