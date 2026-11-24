import { Skeleton } from "@/components/ui/skeleton";

/** A geometria da ficha (mídia, título, descrição, ações, abas), para o jogo chegar sem salto. */
export function GameSkeleton() {
  return (
    <div aria-label="Carregando o jogo">
      <Skeleton className="-mx-4 -mt-3 aspect-video max-h-[38dvh] w-auto rounded-none sm:-mx-8 min-[900px]:mx-auto min-[900px]:mt-0 min-[900px]:max-h-[52dvh] min-[900px]:max-w-4xl min-[900px]:rounded-card" />
      <div className="mx-auto mt-2 max-w-3xl space-y-6">
        <div>
          <div className="h-11" />
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-2 h-4 w-40" />
          <Skeleton className="mt-4 h-[4.125rem] w-full" />
          <Skeleton className="mt-4 h-11 w-56 rounded-full" />
        </div>
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="h-28 w-full rounded-card" />
      </div>
    </div>
  );
}
