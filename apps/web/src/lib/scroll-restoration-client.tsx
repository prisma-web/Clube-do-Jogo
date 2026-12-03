"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { installScrollRestoration, startPage } from "./scroll-restoration";

export function ScrollRestoration() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    startPage(pathname);
  }, [pathname]);
  useLayoutEffect(() => {
    installScrollRestoration();
  }, []);
  return null;
}
