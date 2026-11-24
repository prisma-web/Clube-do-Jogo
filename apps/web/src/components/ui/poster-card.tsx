"use client";

import Link from "@/components/app-link";
import { cn } from "@/lib/utils";
import { Poster } from "./poster";
import { Skeleton } from "./skeleton";

/**
 * Cartão de jogo "pôster primeiro" (estilo Letterboxd): a capa domina, o título fica numa linha embaixo e os
 * metadados numa linha em rótulo secundário. Nada de barra de título, rodapé ou borda. `overlay` é o controle
 * que flutua no canto da capa (ex.: adicionar).
 */
export function PosterCard({
  href,
  title,
  src,
  meta,
  overlay,
  className,
}: {
  href: string;
  title: string;
  src?: string | null;
  /** Linha de apoio (ano, nota, quem jogou). Sempre reserva a altura de uma linha. */
  meta?: React.ReactNode;
  overlay?: React.ReactNode;
  className?: string;
}) {
  return (
    <li className={cn("group relative min-w-0", className)}>
      <Link href={href} className="block rounded-[calc(var(--r-card)-4px)] outline-offset-4">
        <Poster
          src={src}
          title={title}
          className="aspect-[264/374] w-full transition-[transform,box-shadow] duration-200 group-hover:shadow-[var(--glass-shadow)] press:scale-[0.97]"
        />
        <span className="mt-2 block truncate text-footnote font-medium text-label">{title}</span>
      </Link>
      <span className="flex h-4 min-w-0 items-center gap-1 text-caption text-label-2">{meta}</span>
      {overlay && <div className="absolute right-1.5 top-1.5">{overlay}</div>}
    </li>
  );
}

/** Mesma geometria do `PosterCard`, para a grade não saltar quando os jogos chegam. */
export function PosterGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <li key={index} aria-hidden>
          <Skeleton className="aspect-[264/374] w-full rounded-[calc(var(--r-card)-4px)]" />
          <Skeleton className="mt-2 h-[1.125rem] w-4/5" />
          <span className="block h-4" />
        </li>
      ))}
    </>
  );
}
