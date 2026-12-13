"use client";

import { Save } from "lucide-react";
import { SAVE_POINT_MS } from "@clube-do-jogo/domain";

export function SavePoint() {
  return (
    <span aria-hidden className="save-point">
      <Save />
      <span className="save-point-track">
        <span style={{ animationDuration: `${SAVE_POINT_MS * 0.8}ms` }} />
      </span>
    </span>
  );
}
