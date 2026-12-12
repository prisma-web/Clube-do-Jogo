"use client";

import { Suspense, use, useEffect, useRef } from "react";
import { LOADER_DELAY_MS, LOADER_MIN_MS, noteRouteWait, useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useRevealOnLeave } from "@/lib/reveal";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("ui-skeleton rounded-control bg-fill-3", className)} />;
}

export function ListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-label="Carregando conteúdo">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="card flex gap-3 p-3">
          <Skeleton className="aspect-[3/4] w-16 shrink-0" />
          <div className="flex flex-1 flex-col justify-center gap-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-7 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SkeletonFrame({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useRevealOnLeave(ref);
  return (
    <div ref={ref} aria-busy="true" data-skeleton={visible ? "shown" : "waiting"} className={visible ? undefined : "invisible"} aria-hidden={visible ? undefined : true}>
      {children}
    </div>
  );
}

export function DelayedSkeleton({
  loading,
  fallback,
  children,
  delay = LOADER_DELAY_MS,
  minVisible = LOADER_MIN_MS,
}: {
  loading: boolean;
  fallback: React.ReactNode;
  children?: React.ReactNode;
  delay?: number;
  minVisible?: number;
}) {
  const visible = useDelayedFlag(loading, delay, minVisible);
  if (visible || loading) return <SkeletonFrame visible={visible}>{fallback}</SkeletonFrame>;
  return <>{children}</>;
}

const never = new Promise<never>(() => {});

function HoldReveal(): null {
  return use(never);
}

export function RouteSkeleton({ children }: { children: React.ReactNode }) {
  useEffect(() => noteRouteWait(), []);
  const visible = useDelayedFlag(true);
  return (
    <>
      <SkeletonFrame visible={visible}>{children}</SkeletonFrame>
      <Suspense fallback={null}>{visible && <HoldReveal />}</Suspense>
    </>
  );
}
