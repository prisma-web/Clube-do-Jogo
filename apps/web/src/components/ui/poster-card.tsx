"use client";

import type { ComponentProps } from "react";
import Link from "@/components/app-link";
import { cn } from "@/lib/utils";
import { holdTriggerClass } from "./hold-press";
import { Poster } from "./poster";
import { Skeleton } from "./skeleton";

const coverRadius = "rounded-[clamp(0px,calc(var(--r-card)-8px),8px)]";
const frameRadius = "rounded-[clamp(0px,calc(var(--r-card)-6px),12px)]";

export type PosterSurface = "none" | "card";

export function PosterCard({
  href,
  title,
  src,
  meta,
  overlay,
  badge,
  trailing,
  titleLines = 1,
  surface = "none",
  linkProps,
  className,
}: {
  href: string;
  title: string;
  src?: string | null;
  meta?: React.ReactNode;
  overlay?: React.ReactNode;
  badge?: React.ReactNode;
  trailing?: React.ReactNode;
  titleLines?: 1 | 2;
  surface?: PosterSurface;
  linkProps?: Omit<ComponentProps<typeof Link>, "href" | "className" | "children">;
  className?: string;
}) {
  const framed = surface === "card";
  const titleClass = cn(
    "block text-footnote font-medium text-label",
    titleLines === 2 ? "line-clamp-2 h-[2.25rem] leading-[1.125rem] [overflow-wrap:anywhere]" : "truncate",
  );
  return (
    <li
      className={cn(
        "group relative min-w-0",
        framed && [frameRadius, "overflow-hidden transition-[transform,box-shadow] duration-200 press:scale-[0.98]"],
        surface === "card" && "card [@media(hover:hover)]:hover:shadow-[var(--glass-shadow)] [@media(hover:hover)]:motion-safe:hover:-translate-y-0.5",
        className,
      )}
    >
      <Link
        href={href}
        draggable={linkProps ? false : undefined}
        {...linkProps}
        className={cn(
          "block outline-offset-4",
          framed ? "rounded-[inherit] outline-offset-[-2px]" : "rounded-[calc(var(--r-card)-4px)]",
          linkProps && holdTriggerClass,
        )}
      >
        <Poster
            src={src}
            title={title}
            className={cn(
              "aspect-[264/374] w-full",
              framed
                ? "rounded-none shadow-none"
                : [
                    coverRadius,
                    "transition-[transform,box-shadow] duration-200 press:scale-[0.97]",
                    "[@media(hover:hover)]:group-hover:shadow-[var(--glass-shadow)] [@media(hover:hover)]:motion-safe:group-hover:-translate-y-0.5",
                  ],
            )}
          />
        <span className={cn("block pt-2", framed && "px-2.5")}>
          <span className={titleClass}>{title}</span>
        </span>
      </Link>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1 text-caption text-label-2",
          trailing ? "h-6" : "h-4",
          framed && "box-content px-2.5 pb-2",
        )}
      >
        {meta}
        {trailing && <span className="ml-auto flex shrink-0 items-center">{trailing}</span>}
      </span>
      {badge && <div className="pointer-events-none absolute right-1.5 top-1.5">{badge}</div>}
      {overlay && <div className="absolute right-1.5 top-1.5">{overlay}</div>}
    </li>
  );
}

export function PosterGridSkeleton({
  count = 12,
  titleLines = 1,
  trailing = false,
  surface = "none",
}: {
  count?: number;
  titleLines?: 1 | 2;
  trailing?: boolean;
  surface?: PosterSurface;
}) {
  const framed = surface === "card";
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <li key={index} aria-hidden className={cn(framed && ["card overflow-hidden", frameRadius])}>
          <Skeleton className={cn("aspect-[264/374] w-full", framed ? "rounded-none" : coverRadius)} />
          <span className={cn("block pt-2", framed && "px-2.5")}>
            <Skeleton className="h-[1.125rem] w-4/5" />
            {titleLines === 2 && <span className="block h-[1.125rem]" />}
          </span>
          <span className={cn("block", trailing ? "h-6" : "h-4", framed && "box-content px-2.5 pb-2")} />
        </li>
      ))}
    </>
  );
}
