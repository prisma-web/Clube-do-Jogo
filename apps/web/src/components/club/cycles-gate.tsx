"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { useAppPick } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export function CyclesGate({ children }: { children: React.ReactNode }) {
  const { cyclesFailed, refreshClubState, showError } = useAppPick("cyclesFailed", "refreshClubState", "showError");
  const [retrying, setRetrying] = useState(false);
  if (!cyclesFailed) return children;
  const retry = () => {
    setRetrying(true);
    void refreshClubState()
      .catch(showError)
      .finally(() => setRetrying(false));
  };
  return (
    <EmptyState
      icon={<AlertCircle />}
      title="Não foi possível carregar"
      action={
        <Button variant="tinted" size="sm" loading={retrying} onClick={retry}>
          Tentar de novo
        </Button>
      }
    />
  );
}
