"use client";

import { useHoldPress, type HoldPressOptions, type QuickMenu } from "./hold-press";
import { holdList, openListFor } from "./hold-list";
import { holdWheel } from "./hold-wheel";

export function useQuickMenu(
  spec: () => QuickMenu | null,
  { hold = "list", anchor = "element", key }: HoldPressOptions & { hold?: "list" | "wheel"; anchor?: "element" | "pointer" } = {},
) {
  const open = () => (holdWheel.isOpen() ? holdWheel : holdList);
  return useHoldPress(
    {
      isOpen: () => holdWheel.isOpen() || holdList.isOpen(),
      open: (request) => {
        if (request.via !== "hold" || hold === "list") return openListFor(spec(), request, anchor);
        const menu = spec();
        if (!menu?.items.length) return false;
        holdWheel.open({ spec: { ...menu, shape: menu.shape ?? "full" }, mode: "drag", x: request.x, y: request.y });
        return true;
      },
      drag: (x, y, slid) => open().drag(x, y, slid),
      release: (slid) => open().release(slid),
      cancel: () => open().cancel(),
    },
    { key },
  );
}
