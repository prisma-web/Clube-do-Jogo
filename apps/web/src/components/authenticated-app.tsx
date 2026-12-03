"use client";

import { AppProvider } from "./app-provider";
import { AppShell } from "./app-shell";
import { ClubProvider } from "./club-provider";
import { ToastProvider } from "./ui/toast";

export function AuthenticatedApp({ children }: { children: React.ReactNode }) {
  return (
    <ClubProvider>
      <ToastProvider>
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </ToastProvider>
    </ClubProvider>
  );
}
