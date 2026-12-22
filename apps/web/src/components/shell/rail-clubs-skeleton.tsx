import { Skeleton } from "@/components/ui/skeleton";

export function RailDivider() {
  return <span aria-hidden className="my-1.5 h-0.5 w-[34px] shrink-0 rounded-full bg-fill-2 rail-wide:mx-3 rail-wide:my-2.5 rail-wide:h-px rail-wide:w-auto rail-wide:self-stretch" />;
}

export function RailClubsSkeleton() {
  return [0, 1].map((index) => <Skeleton key={index} className="my-[3px] size-[46px] shrink-0 rounded-[15px] rail-wide:ml-2.5 rail-wide:self-start" />);
}
