"use client";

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

function SkeletonFrame({ children }: { children: React.ReactNode }) {
  return (
    <div aria-busy="true" data-skeleton="shown">
      {children}
    </div>
  );
}

export function DelayedSkeleton({ loading, fallback, children }: { loading: boolean; fallback: React.ReactNode; children?: React.ReactNode }) {
  if (loading) return <SkeletonFrame>{fallback}</SkeletonFrame>;
  return <>{children}</>;
}

export function RouteSkeleton({ children }: { children: React.ReactNode }) {
  return <SkeletonFrame>{children}</SkeletonFrame>;
}
