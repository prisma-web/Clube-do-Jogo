"use client";

import { AppProvider } from "./app-provider";
import { AppShell } from "./app-shell";
import { ClubProvider } from "./club-provider";
import { ToastProvider } from "./ui/toast";

/** Session, clubs, cycles and the app chrome: everything a signed-in screen needs. */
export function AuthenticatedApp({ children }: { children: React.ReactNode }) {
  return (
    <ClubProvider>
      {/* The toast sits above the app state: AppProvider reports errors and "Salvando…" through it. */}
      <ToastProvider>
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </ToastProvider>
    </ClubProvider>
  );
}
