"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// The authenticated tree (Supabase client, providers, shell, quick-voting deck, reward and
// product-update dialogs) is a separate chunk, so public pages do not download it.
const AuthenticatedApp = dynamic(() =>
  import("./authenticated-app").then((mod) => mod.AuthenticatedApp),
);

/**
 * Public pages that need neither a session nor club data. `/entrar` and `/convite/*` still
 * use the app providers (sign-in operations, accepting an invite), so they stay in the app.
 */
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
