"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { CloudOff } from "lucide-react";
import { SESSION_RETRY } from "@clube-do-jogo/domain";
import { retryWebSession } from "@/lib/web-session";
import { Button, ButtonLink } from "./ui/button";
import { EmptyState } from "./ui/empty-state";

export function SessionRetry() {
  const pathname = usePathname();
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
          <div className="flex flex-col items-center gap-2">
            <Button loading={trying} onClick={() => void retry()}>
              {SESSION_RETRY.action}
            </Button>
            <ButtonLink href={`/entrar?next=${encodeURIComponent(pathname)}`} variant="plain">
              {SESSION_RETRY.signIn}
            </ButtonLink>
          </div>
        }
      />
    </main>
  );
}
