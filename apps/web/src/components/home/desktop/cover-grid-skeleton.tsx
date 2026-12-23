import { Skeleton } from "@/components/ui/skeleton";

export function CoverGridSkeleton({ count = 18 }: { count?: number }) {
  return (
    <div aria-hidden className="dh-grid">
      {Array.from({ length: count }, (_, index) => (
        <CoverTileSkeleton key={index} />
      ))}
    </div>
  );
}

export function CoverTileSkeleton() {
  return (
    <div>
      <Skeleton className="aspect-[2/3] w-full" />
      <Skeleton className="mt-3 h-4 w-4/5" />
      <Skeleton className="mt-1.5 h-3.5 w-1/3" />
    </div>
  );
}
