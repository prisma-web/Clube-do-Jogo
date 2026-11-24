import { Skeleton } from "@/components/ui/skeleton";

/** A geometria da ficha (faixa, capa ao lado do título, ações, descrição, abas), para o jogo chegar sem salto. */
export function GameSkeleton() {
  return (
    <div aria-label="Carregando o jogo">
      <Skeleton className="-mx-4 -mt-3 aspect-video max-h-[44dvh] w-auto rounded-none [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:max-h-[46dvh] min-[900px]:rounded-t-card" />
      <div className="mx-auto max-w-3xl">
        <div className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:-mt-28 min-[900px]:gap-6">
          <Skeleton className="aspect-[2/3] w-[6.5rem] shrink-0 rounded-[calc(var(--r-card)-4px)] sm:w-32 min-[900px]:w-44" />
          <div className="flex-1 pb-0.5">
            <Skeleton className="h-7 w-4/5" />
            <Skeleton className="mt-2 h-4 w-24" />
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <Skeleton className="h-11 flex-1 rounded-button sm:w-36 sm:flex-none" />
          <Skeleton className="h-11 w-[9.75rem] rounded-button" />
          <Skeleton className="size-11 rounded-button" />
        </div>
        <Skeleton className="mt-5 h-[5.5rem] w-full" />
        <Skeleton className="mt-6 h-10 w-full rounded-button" />
      </div>
    </div>
  );
}
