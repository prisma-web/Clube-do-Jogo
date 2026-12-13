"use client";

import { AlertCircle } from "lucide-react";
import { revealPhase } from "@clube-do-jogo/domain";
import { Button } from "./button";
import { EmptyState } from "./empty-state";
import { DelayedSkeleton } from "./skeleton";

export function QueryState<T>({
  query,
  skeleton,
  empty,
  isEmpty,
  errorTitle = "Não foi possível carregar",
  children,
}: {
  query: { data: T | undefined; error: Error | null; refetch: () => unknown };
  skeleton: React.ReactNode;
  empty?: React.ReactNode;
  isEmpty?: (data: T) => boolean;
  errorTitle?: string;
  children: (data: T) => React.ReactNode;
}) {
  const phase = revealPhase({ hasData: query.data !== undefined, failed: !!query.error });
  if (phase === "skeleton") return <DelayedSkeleton loading fallback={skeleton} />;
  if (query.data !== undefined) {
    if (empty && isEmpty?.(query.data)) return <>{empty}</>;
    return <>{children(query.data)}</>;
  }
  return (
    <EmptyState
      icon={<AlertCircle />}
      title={errorTitle}
      message={query.error?.message}
      action={
        <Button variant="tinted" size="sm" onClick={() => void query.refetch()}>
          Tentar de novo
        </Button>
      }
    />
  );
}
