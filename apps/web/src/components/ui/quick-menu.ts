"use client";

/**
 * One trigger, the right menu for how it was asked for: a touch hold opens the `hold` kind (the list anywhere; the
 * wheel only where there is room around the finger, e.g. a cover in a grid), and a right-click or a key always
 * opens the list (a context menu reads as a list with a mouse or a keyboard). Same `QuickMenu` for both.
 */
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
