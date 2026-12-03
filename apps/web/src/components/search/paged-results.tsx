"use client";

import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { userErrorMessage } from "@/lib/user-errors";
import { cn } from "@/lib/utils";
import type { usePagedQuery } from "./use-paged-query";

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

export function PagedResults<T extends { id: string }>({
  query,
  errorTitle,
  skeleton,
  empty,
  children,
}: {
  query: ReturnType<typeof usePagedQuery<T>>;
  errorTitle: string;
  skeleton: React.ReactNode;
  empty: React.ReactNode;
  children: (items: readonly T[]) => React.ReactNode;
}) {
  const { items, isPlaceholder } = query;
  if (query.status === "error")
    return <LoadFailure title={errorTitle} error={query.error} busy={query.isRefreshing} retry={query.refresh} />;
  if (!items || (isPlaceholder && !items.length)) return <DelayedSkeleton loading fallback={skeleton} />;
  if (!items.length) return <>{empty}</>;
  return (
    <>
      <div aria-busy={isPlaceholder} className={cn("transition-opacity duration-200", isPlaceholder && "opacity-50")}>
        {children(items)}
      </div>
      {query.loadMoreError && (
        <p role="alert" className="tone-negative tone-text mt-6 text-center text-subhead">
          {query.loadMoreError}
        </p>
      )}
      {query.hasMore && (
        <Button variant="gray" block className="mt-8" loading={query.loadingMore} onClick={() => void query.loadMore()}>
          Carregar mais
        </Button>
      )}
    </>
  );
}
