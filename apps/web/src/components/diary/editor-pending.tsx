"use client";

import { useState } from "react";
import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export function EditorPending({ failed, onRetry }: { failed: boolean; onRetry: () => Promise<unknown> }) {
  const [retrying, setRetrying] = useState(false);
  if (!failed) return <div className="min-h-[24rem]" aria-busy="true" />;
  return (
    <div className="grid min-h-[24rem] place-items-center">
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar"
        message="Confira sua conexão e tente de novo."
        action={
          <Button
            variant="tinted"
            loading={retrying}
            onClick={() => {
              setRetrying(true);
              void onRetry().finally(() => setRetrying(false));
            }}
          >
            Tentar de novo
          </Button>
        }
      />
    </div>
  );
}
