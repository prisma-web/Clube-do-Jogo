"use client";

import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { userErrorMessage } from "@/lib/user-errors";
import { cn } from "@/lib/utils";

export function LoadFailure({ title, error, busy, retry }: { title: string; error: Error | null; busy: boolean; retry: () => unknown }) {
  return (
    <EmptyState
      icon={<CloudOff />}
      title={title}
      message={userErrorMessage(error, "Confira sua conexão e tente de novo.")}
      action={
        <Button variant="tinted" loading={busy} onClick={() => void retry()}>
          Tentar novamente
        </Button>
      }
    />
  );
}

export interface PagedQuery<T> {
  items: readonly T[] | undefined;
  error: Error | null;
  isFetching: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
  hasNextPage?: boolean;
  fetchNextPage?: () => unknown;
  isFetchingNextPage?: boolean;
  isFetchNextPageError?: boolean;
}

export function PagedResults<T extends { id: string }>({
  query,
  errorTitle,
  skeleton,
  empty,
  children,
}: {
  query: PagedQuery<T>;
  errorTitle: string;
  skeleton: React.ReactNode;
  empty: React.ReactNode;
  children: (items: readonly T[]) => React.ReactNode;
}) {
  const { items, isPlaceholderData: isPlaceholder } = query;
  if (!items && query.error)
    return <LoadFailure title={errorTitle} error={query.error} busy={query.isFetching} retry={query.refetch} />;
  if (!items || (isPlaceholder && !items.length)) return <DelayedSkeleton loading fallback={skeleton} />;
  if (!items.length) return <>{empty}</>;
  return (
    <>
      <div aria-busy={isPlaceholder} className={cn("transition-opacity duration-200", isPlaceholder && "opacity-50")}>
        {children(items)}
      </div>
      {query.isFetchNextPageError && (
        <p role="alert" className="tone-negative tone-text mt-6 text-center text-subhead">
          {userErrorMessage(query.error, "Não foi possível carregar mais.")}
        </p>
      )}
      {!isPlaceholder && query.hasNextPage && (
        <Button variant="gray" block className="mt-8" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage?.()}>
          Carregar mais
        </Button>
      )}
    </>
  );
}
