"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

const widths = {
  /** Formulários e listas de ajustes (largura legível). */
  sm: "max-w-xl",
  md: "max-w-2xl",
  /** Grades de capas e telas de conteúdo. */
  lg: "max-w-5xl",
  full: "",
} as const;

/** Coluna da tela: largura máxima legível e ritmo vertical de 24 px entre seções. */
export function Page({
  width = "md",
  className,
  children,
}: {
  width?: keyof typeof widths;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("mx-auto w-full space-y-6", widths[width], className)}>{children}</div>;
}

/** "‹ Voltar" em texto de acento (barra de navegação iOS). Volta no histórico do app ou cai em `fallbackHref`. */
/** Volta pelo histórico do app quando há de onde voltar; senão substitui pela rota de reserva. */
export function useAppBack(fallbackHref: string) {
  const router = useRouter();
  return () => {
    if (window.history.length > 1 && window.history.state?.__clubeHasAppBack) router.back();
    else router.replace(fallbackHref);
  };
}

export function BackLink({ fallbackHref, label = "Voltar" }: { fallbackHref: string; label?: string }) {
  const back = useAppBack(fallbackHref);
  return (
    <button
      type="button"
      onClick={back}
      className="-ml-2 inline-flex min-h-11 items-center gap-0.5 rounded-button pl-1 pr-3 text-body text-accent-text transition-colors hover:bg-fill-4"
    >
      <ChevronLeft aria-hidden className="size-5" strokeWidth={2.4} />
      {label}
    </button>
  );
}

/**
 * Cabeçalho da tela: título grande (HIG large title), linha de apoio em rótulo secundário e uma ação à direita.
 * `back` mostra o "‹ Voltar" acima do título em telas de segundo nível.
 */
export function PageHeader({
  title,
  subtitle,
  trailing,
  back,
  backLabel,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Rota de retorno quando não há histórico (ativa o "‹ Voltar"). */
  back?: string;
  backLabel?: string;
  className?: string;
}) {
  return (
    <header className={cn("min-w-0", className)}>
      {back && <BackLink fallbackHref={back} label={backLabel} />}
      <div className="flex min-w-0 items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">{title}</h1>
          {subtitle && <p className="mt-1 text-subhead text-label-2">{subtitle}</p>}
        </div>
        {trailing && <div className="flex shrink-0 items-center gap-2 pb-0.5">{trailing}</div>}
      </div>
    </header>
  );
}

/** Título de seção fora de listas agrupadas (title3) com ação opcional à direita. */
export function SectionHeader({
  title,
  action,
  className,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-8 items-center justify-between gap-3", className)}>
      <h2 className="font-display min-w-0 truncate text-title3 text-label">{title}</h2>
      {action}
    </div>
  );
}
