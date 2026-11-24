"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { installScrollRestoration, setRenderedPath } from "./scroll-restoration";

/** Mounted once in the root layout: saves and restores the window scroll per history entry. */
export function ScrollRestoration() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    setRenderedPath(pathname);
  }, [pathname]);
  // A layout effect, so it runs before the screens' own effects (the shell asks which entry the app
  // was opened on).
  useLayoutEffect(() => {
    installScrollRestoration();
  }, []);
  return null;
}
