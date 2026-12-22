"use client";

import { useMediaQuery } from "@/hooks/use-media-query";

export const DESKTOP_QUERY = "(min-width: 900px)";

export function useDesktop() {
  return useMediaQuery(DESKTOP_QUERY);
}
