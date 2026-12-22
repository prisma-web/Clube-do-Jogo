"use client";

import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useLayoutEffect } from "react";
import { emitUrlChange } from "@/hooks/use-url-state";
import { isLandingPath } from "@/lib/landing";

const AuthenticatedApp = dynamic(() =>
  import("./authenticated-app").then((mod) => mod.AuthenticatedApp),
);

function isPublicPath(pathname: string) {
  return (
    isLandingPath(pathname) ||
    pathname === "/recuperar-senha" ||
    pathname === "/suporte" ||
    pathname.startsWith("/legal/") ||
    pathname.startsWith("/auth/")
  );
}

function UrlChanges() {
  const navigation = useSearchParams();
  useLayoutEffect(emitUrlChange, [navigation]);
  return null;
}

export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isPublicPath(pathname)) return <>{children}</>;
  return (
    <>
      <Suspense fallback={null}>
        <UrlChanges />
      </Suspense>
      <AuthenticatedApp>{children}</AuthenticatedApp>
    </>
  );
}
