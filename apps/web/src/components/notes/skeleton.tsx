import { Skeleton } from "@/components/ui/skeleton";

/** Same geometry as the real entries, so the journal arrives without a jump. */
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

/** The journal page before its code arrives: back button, cover and title, then the timeline. */
export function NotesJournalSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[720px] space-y-6">
      <div>
        <Skeleton className="h-11 w-40 rounded-button" />
        <div className="mt-2 flex items-center gap-4">
          <Skeleton className="aspect-[3/4] w-14 shrink-0 rounded-[8px] sm:w-16" />
          <div className="flex-1">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="mt-2 h-4 w-32" />
          </div>
        </div>
      </div>
      <NotesTimelineSkeleton />
    </div>
  );
}
