"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { installScrollRestoration, setRenderedPath } from "./scroll-restoration";

export function ScrollRestoration() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    setRenderedPath(pathname);
  }, [pathname]);
  useLayoutEffect(() => {
    installScrollRestoration();
  }, []);
  return null;
}
