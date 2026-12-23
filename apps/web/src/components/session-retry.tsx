"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CloudOff } from "lucide-react";
import { SESSION_NOTICE_DELAY_MS, SESSION_RETRY } from "@clube-do-jogo/domain";
import { retryWebSession } from "@/lib/web-session";
import { Button, ButtonLink, type ButtonSize } from "./ui/button";
import { EmptyState } from "./ui/empty-state";

function RetryButton({ size }: { size?: ButtonSize }) {
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    setTrying(true);
    await retryWebSession();
    setTrying(false);
  };
  return (
    <Button size={size} loading={trying} onClick={() => void retry()}>
      {SESSION_RETRY.action}
    </Button>
  );
}

export function SessionNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SESSION_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="session-notice toast-dock pointer-events-none fixed inset-x-0 z-[390] flex justify-center px-4">
      {shown && (
        <div className="glass-strong pointer-events-auto flex min-h-12 max-w-md items-center gap-3 rounded-[24px] py-1.5 pl-5 pr-2 text-subhead text-label">
          <span className="min-w-0 py-1">{SESSION_RETRY.waiting}</span>
          <RetryButton size="sm" />
        </div>
      )}
    </div>
  );
}

export function SessionRetry() {
  const pathname = usePathname();
  return (
    <main className="grid min-h-svh place-items-center bg-bg px-5 text-label">
      <EmptyState
        icon={<CloudOff />}
        title={SESSION_RETRY.title}
        message={SESSION_RETRY.message}
        action={
          <div className="flex flex-col items-center gap-2">
            <RetryButton />
            <ButtonLink href={`/entrar?next=${encodeURIComponent(pathname)}`} variant="plain">
              {SESSION_RETRY.signIn}
            </ButtonLink>
          </div>
        }
      />
    </main>
  );
}
