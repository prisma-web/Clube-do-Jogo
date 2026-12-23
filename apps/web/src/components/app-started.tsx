"use client";

import { useEffect } from "react";
import { markAppStarted } from "@/lib/script-recovery";

export function AppStarted() {
  useEffect(markAppStarted, []);
  return null;
}
