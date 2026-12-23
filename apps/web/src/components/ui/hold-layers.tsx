"use client";

import { HoldListLayer } from "./hold-list-layer";
import { HoldWheelLayer } from "./hold-wheel-layer";

export function HoldLayers() {
  return (
    <>
      <HoldWheelLayer />
      <HoldListLayer />
    </>
  );
}
