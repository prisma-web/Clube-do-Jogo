"use client";

import { useState } from "react";
import { CloudOff } from "lucide-react";
import { SESSION_RETRY } from "@clube-do-jogo/domain";
import { retryWebSession } from "@/lib/web-session";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";

export function SessionRetry() {
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    setTrying(true);
    await retryWebSession();
    setTrying(false);
  };
  return (
    <main className="grid min-h-svh place-items-center bg-bg px-5 text-label">
      <EmptyState
        icon={<CloudOff />}
        title={SESSION_RETRY.title}
        message={SESSION_RETRY.message}
        action={
          <Button loading={trying} onClick={() => void retry()}>
            {SESSION_RETRY.action}
          </Button>
        }
      />
    </main>
  );
}
