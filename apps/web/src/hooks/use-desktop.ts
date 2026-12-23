"use client";

import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY } from "@/lib/desktop-query";

export function useDesktop() {
  return useMediaQuery(DESKTOP_QUERY);
}
