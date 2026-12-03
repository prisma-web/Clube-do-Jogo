"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

const AuthenticatedApp = dynamic(() =>
  import("./authenticated-app").then((mod) => mod.AuthenticatedApp),
);

function isPublicPath(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/recuperar-senha" ||
    pathname.startsWith("/legal/") ||
    pathname.startsWith("/auth/")
  );
}

export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isPublicPath(pathname)) return <>{children}</>;
  return <AuthenticatedApp>{children}</AuthenticatedApp>;
}
