"use client";

import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { webQueryClient } from "@/lib/query-client";
import { AppProvider } from "./app-provider";
import { AppShell } from "./app-shell";
import { ThemeSparks } from "./theme-sparks";
import { ClubProvider } from "./club-provider";
import { ToastProvider } from "./ui/toast";

export function AuthenticatedApp({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(webQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ClubProvider>
        <ToastProvider>
          <AppProvider>
            <AppShell>{children}</AppShell>
            <ThemeSparks />
          </AppProvider>
        </ToastProvider>
      </ClubProvider>
    </QueryClientProvider>
  );
}
