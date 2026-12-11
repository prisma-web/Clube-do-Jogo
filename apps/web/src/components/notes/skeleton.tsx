import { Skeleton } from "@/components/ui/skeleton";

export function NotesTimelineSkeleton() {
  return (
    <div className="space-y-2.5" aria-label="Carregando as anotações">
      <Skeleton className="mb-3 ml-1 h-4 w-28" />
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-44 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </div>
  );
}
