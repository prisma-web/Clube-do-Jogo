"use client";

import type { ComponentProps } from "react";
import Link from "@/components/app-link";
import { cn } from "@/lib/utils";
import { holdWheelTriggerClass } from "./hold-wheel";
import { Poster } from "./poster";
import { Skeleton } from "./skeleton";

/**
 * A grid cover is small: a softer corner than a card's (the cover apps use 2–8 px), still following the theme
 * (square themes stay square).
 */
const coverRadius = "rounded-[clamp(0px,calc(var(--r-card)-8px),8px)]";

/**
 * Cartão de jogo "pôster primeiro" (estilo Letterboxd): a capa domina, o título fica embaixo (uma ou duas linhas)
 * e os metadados numa linha em rótulo secundário. Nada de barra de título, rodapé ou borda.
 *
 * - `overlay`: um controle que flutua no canto da capa (ex.: o menu de status das prateleiras).
 * - `badge`: uma marca sem toque no canto da capa (ex.: o status da pessoa no Explorar).
 * - `trailing`: no fim da linha de apoio (ex.: o "…" que abre a Roda do jogo).
 * - `linkProps`: props extras do link da capa (ex.: os gatilhos da Roda: segurar, botão direito, tecla de menu).
 */
export function PosterCard({
  href,
  title,
  src,
  meta,
  overlay,
  badge,
  trailing,
  titleLines = 1,
  linkProps,
  className,
}: {
  href: string;
  title: string;
  src?: string | null;
  /** Linha de apoio (ano, nota, quem jogou). Sempre reserva a altura de uma linha. */
  meta?: React.ReactNode;
  overlay?: React.ReactNode;
  badge?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Duas linhas reservadas para o título (grades em que o nome é o que identifica o jogo). */
  titleLines?: 1 | 2;
  linkProps?: Omit<ComponentProps<typeof Link>, "href" | "className" | "children">;
  className?: string;
}) {
  return (
    <li className={cn("group relative min-w-0", className)}>
      <Link
        href={href}
        draggable={linkProps ? false : undefined}
        {...linkProps}
        className={cn("block rounded-[calc(var(--r-card)-4px)] outline-offset-4", linkProps && holdWheelTriggerClass)}
      >
        <Poster
          src={src}
          title={title}
          className={cn(
            "aspect-[264/374] w-full transition-[transform,box-shadow,filter] duration-200 press:scale-[0.97]",
            coverRadius,
            // Mouse: the cover rises a little and gets the floating shadow; touch keeps the press.
            "[@media(hover:hover)]:group-hover:shadow-[var(--glass-shadow)] [@media(hover:hover)]:motion-safe:group-hover:-translate-y-0.5",
          )}
        />
        <span
          className={cn(
            "mt-2 block text-footnote font-medium text-label",
            titleLines === 2 ? "line-clamp-2 h-[2.25rem] leading-[1.125rem] [overflow-wrap:anywhere]" : "truncate",
          )}
        >
          {title}
        </span>
      </Link>
      <span className={cn("flex min-w-0 items-center gap-1 text-caption text-label-2", trailing ? "h-6" : "h-4")}>
        {meta}
        {trailing && <span className="ml-auto flex shrink-0 items-center">{trailing}</span>}
      </span>
      {badge && <div className="pointer-events-none absolute right-1.5 top-1.5">{badge}</div>}
      {overlay && <div className="absolute right-1.5 top-1.5">{overlay}</div>}
    </li>
  );
}

/** Mesma geometria do `PosterCard`, para a grade não saltar quando os jogos chegam. */
export function PosterGridSkeleton({ count = 12, titleLines = 1, trailing = false }: { count?: number; titleLines?: 1 | 2; trailing?: boolean }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <li key={index} aria-hidden>
          <Skeleton className={cn("aspect-[264/374] w-full", coverRadius)} />
          <Skeleton className="mt-2 h-[1.125rem] w-4/5" />
          {titleLines === 2 && <span className="block h-[1.125rem]" />}
          <span className={cn("block", trailing ? "h-6" : "h-4")} />
        </li>
      ))}
    </>
  );
}
