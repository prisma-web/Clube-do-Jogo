import { Skeleton } from "@/components/ui/skeleton";

/**
 * A geometria da ficha (pano de fundo, capa ao lado do título, ações, seu resumo, sinopse), no celular e no
 * desktop (capa, ações e resumo numa coluna à esquerda), para o jogo chegar sem salto.
 */
export function GameSkeleton() {
  return (
    <div aria-label="Carregando o jogo">
      <Skeleton className="-mx-4 -mt-3 aspect-video max-h-[44dvh] w-auto rounded-none [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:max-h-[46dvh] min-[900px]:rounded-t-card" />
      <div className="relative mx-auto max-w-3xl min-[900px]:grid min-[900px]:max-w-5xl min-[900px]:grid-cols-[13.5rem_minmax(0,1fr)] min-[900px]:grid-rows-[auto_auto_auto_auto_1fr] min-[900px]:gap-x-10 min-[900px]:px-4 min-[900px]:[grid-template-areas:'poster_title'_'poster_main'_'actions_main'_'summary_main'_'._main']">
        <div className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:contents">
          <Skeleton className="aspect-[2/3] w-[6.5rem] shrink-0 rounded-[calc(var(--r-card)-4px)] sm:w-32 min-[900px]:relative min-[900px]:-mt-32 min-[900px]:!w-full min-[900px]:[grid-area:poster]" />
          <div className="flex-1 pb-0.5 min-[900px]:self-end min-[900px]:[grid-area:title]">
            <Skeleton className="h-7 w-4/5 min-[900px]:h-9" />
            <Skeleton className="mt-2 h-4 w-24" />
          </div>
        </div>
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 min-[900px]:mt-4 min-[900px]:grid-cols-2 min-[900px]:self-start min-[900px]:[grid-area:actions]">
          <Skeleton className="col-span-3 h-11 rounded-button min-[900px]:col-span-2" />
          <Skeleton className="h-11 rounded-button min-[900px]:col-span-2" />
          <Skeleton className="h-11 w-11 rounded-button min-[900px]:w-auto" />
          <Skeleton className="h-11 w-11 rounded-button min-[900px]:w-auto" />
        </div>
        <div className="mt-6 min-[900px]:self-start min-[900px]:[grid-area:summary]">
          <Skeleton className="mx-4 mb-1.5 h-4 w-24" />
          <Skeleton className="h-11 w-full rounded-card" />
        </div>
        <div className="mt-6 min-[900px]:mt-4 min-[900px]:[grid-area:main]">
          <Skeleton className="h-[5.5rem] w-full" />
        </div>
      </div>
    </div>
  );
}
