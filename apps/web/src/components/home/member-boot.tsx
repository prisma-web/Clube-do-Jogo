import { Skeleton } from "@/components/ui/skeleton";
import { GotyCardSkeleton } from "./goty-card";

export function MemberBoot() {
  return (
    <div className="boot-member mb-5 space-y-4" aria-hidden>
      <Skeleton className="h-10 w-full rounded-button sm:max-w-sm coarse:h-11" />
      <Skeleton className="h-[4.25rem] w-full rounded-card" />
      <div className="max-w-xl">
        <GotyCardSkeleton />
      </div>
    </div>
  );
}
