"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export function AfterFreshRead({ read, children }: { read: () => Promise<boolean>; children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const load = () => read().then((ok) => setState(ok ? "ready" : "failed"));
  const onOpen = useEffectEvent(load);
  useEffect(() => {
    void onOpen();
  }, []);

  if (state === "ready" && children) return children;
  if (state !== "failed") return <div className="min-h-[24rem]" aria-busy="true" />;
  return (
    <div className="grid min-h-[24rem] place-items-center">
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar"
        message="Confira sua conexão e tente de novo."
        action={
          <Button
            variant="tinted"
            onClick={() => {
              setState("loading");
              void load();
            }}
          >
            Tentar de novo
          </Button>
        }
      />
    </div>
  );
}
