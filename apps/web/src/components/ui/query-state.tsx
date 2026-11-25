"use client";

import { AlertCircle } from "lucide-react";
import type { QueryStatus } from "@/hooks/use-stale-query";
import { Button } from "./button";
import { EmptyState } from "./empty-state";
import { DelayedSkeleton } from "./skeleton";

export function QueryState<T>({
  query,
  skeleton,
  empty,
  errorTitle = "Não foi possível carregar",
  children,
}: {
  query: { data: T | undefined; status: QueryStatus; error: Error | null; refresh: () => unknown };
  skeleton: React.ReactNode;
  empty?: React.ReactNode;
  errorTitle?: string;
  children: (data: T) => React.ReactNode;
}) {
  if (query.data !== undefined) {
    if (query.status === "empty" && empty) return <>{empty}</>;
    return <>{children(query.data)}</>;
  }
  if (query.status === "error")
    return (
      <EmptyState
        icon={<AlertCircle />}
        title={errorTitle}
        message={query.error?.message}
        action={
          <Button variant="tinted" size="sm" onClick={() => void query.refresh()}>
            Tentar de novo
          </Button>
        }
      />
    );
  return <DelayedSkeleton loading fallback={skeleton} />;
}
