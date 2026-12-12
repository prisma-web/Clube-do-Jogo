"use client";

import { useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/use-app-router";
import { useNav } from "@/hooks/use-nav-target";
import { hasAppBack } from "@/lib/scroll-restoration";
import { isMainScreen } from "@/lib/sections";
import { cn } from "@/lib/utils";

const widths = {
  sm: "max-w-xl",
  md: "max-w-2xl",
  lg: "max-w-5xl",
  full: "",
} as const;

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

export function useAppBack(fallbackHref: string) {
  const router = useAppRouter();
  const nav = useNav();
  useEffect(() => {
    if (!hasAppBack()) nav.prefetch(fallbackHref);
  }, [fallbackHref, nav]);
  return () => {
    if (hasAppBack()) router.back();
    else nav.replace(fallbackHref);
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

export function PageHeader({
  title,
  subtitle,
  trailing,
  back,
  backLabel = "Voltar",
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  back?: string;
  backLabel?: string;
  className?: string;
}) {
  const main = isMainScreen(usePathname());
  const fallbackHref = back ?? (main ? undefined : "/inicio");
  const goBack = useAppBack(fallbackHref ?? "/inicio");
  return (
    <header
      className={cn(
        "min-w-0",
        fallbackHref
          ? "max-[900px]:sticky max-[900px]:top-[var(--page-header-top,0px)] max-[900px]:z-30 max-[900px]:-mx-4 max-[900px]:-mt-[calc(0.75rem+var(--page-header-safe,0px))] max-[900px]:flex max-[900px]:h-[calc(52px+var(--page-header-safe,0px))] max-[900px]:items-center max-[900px]:gap-1 max-[900px]:px-2 max-[900px]:pt-[var(--page-header-safe,0px)]"
          : !trailing && "max-[900px]:sr-only",
        className,
      )}
    >
      {fallbackHref && (
        <>
          <span aria-hidden className="shell-topbar absolute inset-0 -z-10 min-[900px]:hidden" />
          <button
            type="button"
            onClick={goBack}
            aria-label={backLabel === "Voltar" ? backLabel : `Voltar para ${backLabel}`}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-button text-body text-accent-text transition-colors hover:bg-fill-4 min-[900px]:-ml-2 min-[900px]:h-11 min-[900px]:w-auto min-[900px]:gap-0.5 min-[900px]:pl-1 min-[900px]:pr-3"
          >
            <ChevronLeft aria-hidden className="size-6 min-[900px]:size-5" strokeWidth={2.4} />
            <span className="hidden min-[900px]:inline">{backLabel}</span>
          </button>
        </>
      )}
      <div className="flex min-w-0 flex-1 items-center justify-between gap-3 min-[900px]:items-end">
        <div className="min-w-0 flex-1">
          <h1
            className={cn(
              "font-display text-label min-[900px]:text-large-title min-[900px]:[overflow-wrap:anywhere]",
              fallbackHref ? "max-[900px]:truncate max-[900px]:text-headline" : "max-[900px]:sr-only",
            )}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-label-2 max-[900px]:truncate max-[900px]:text-caption min-[900px]:mt-1 min-[900px]:text-subhead">
              {subtitle}
            </p>
          )}
        </div>
        {trailing && <div className="flex shrink-0 items-center gap-2 min-[900px]:pb-0.5">{trailing}</div>}
      </div>
    </header>
  );
}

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
