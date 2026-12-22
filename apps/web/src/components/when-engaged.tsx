"use client";

import { Suspense, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { whenIdle } from "@/lib/keep-loading";

const SIGNS = ["pointerdown", "keydown", "focusin", "click"] as const;

let engaged = false;
const listeners = new Set<() => void>();

function engage() {
  engaged = true;
  for (const sign of SIGNS) window.removeEventListener(sign, engage, true);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  if (!engaged && !listeners.size) for (const sign of SIGNS) window.addEventListener(sign, engage, true);
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function CancelWhileLoading({ cancel }: { cancel: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && cancel();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (window.location.pathname !== pathname) cancel();
    };
  }, [pathname, cancel]);
  return null;
}

export function LateLayer({ cancel, children }: { cancel?: () => void; children: React.ReactNode }) {
  return <Suspense fallback={cancel && <CancelWhileLoading cancel={cancel} />}>{children}</Suspense>;
}

interface WhenEngagedProps {
  now?: boolean;
  ahead?: ReadonlyArray<() => Promise<unknown>>;
  children: React.ReactNode;
}

export function WhenEngaged({ now = false, ahead, children }: WhenEngagedProps) {
  const used = useSyncExternalStore(
    subscribe,
    () => engaged,
    () => false,
  );
  useEffect(() => {
    if (ahead) whenIdle(() => ahead.forEach((load) => void load()));
  }, [ahead]);
  return used || now ? children : null;
}
