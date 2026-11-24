"use client";

import { AppProvider } from "./app-provider";
import { AppShell } from "./app-shell";
import { ClubProvider } from "./club-provider";
import { ToastProvider } from "./ui/toast";

/** Session, clubs, cycles and the app chrome: everything a signed-in screen needs. */
export function AuthenticatedApp({ children }: { children: React.ReactNode }) {
  return (
    <ClubProvider>
      <AppProvider>
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </AppProvider>
    </ClubProvider>
  );
}
