"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { sectionOf } from "@/lib/sections";

let previousPath: string | null = null;

function isDrillDown(from: string | null, to: string) {
  if (!from || from === to) return false;
  const section = sectionOf(to);
  if (!section || section !== sectionOf(from)) return false;
  return to.split("/").length > from.split("/").length;
}

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [push] = useState(() => isDrillDown(previousPath, pathname));
  useEffect(() => {
    previousPath = pathname;
  }, [pathname]);
  return <div className={push ? "ui-push" : undefined}>{children}</div>;
}
