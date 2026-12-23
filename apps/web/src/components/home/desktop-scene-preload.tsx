"use client";

import { preload } from "react-dom";
import { DESKTOP_QUERY } from "@/lib/desktop-query";

export function DesktopScenePreload({ scene }: { scene: string }) {
  preload(scene, { as: "image", media: DESKTOP_QUERY, fetchPriority: "high" });
  return null;
}
