"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const PRESS_EVENTS = [
  "pointerdown",
  "pointerup",
  "pointercancel",
  "mousedown",
  "mouseup",
  "touchstart",
  "touchmove",
  "touchend",
  "click",
  "dblclick",
  "contextmenu",
] as const;
const LATE_CLICK_MS = 350;

export function PressShield({ open, onPress }: { open: boolean; onPress: () => void }) {
  const [pressed, setPressed] = useState(false);
  const shown = open || pressed;
  return shown ? createPortal(<Shield onPress={onPress} onHold={setPressed} />, document.body) : null;
}

function Shield({ onPress, onHold }: { onPress: () => void; onHold: (held: boolean) => void }) {
  const node = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onPress, onHold });
  useLayoutEffect(() => {
    callbacks.current = { onPress, onHold };
  });
  useEffect(() => {
    const shield = node.current;
    if (!shield) return;
    let late = 0;
    const release = () => callbacks.current.onHold(false);
    const handle = (event: Event) => {
      event.stopPropagation();
      if (event.type === "mousedown" || event.type === "contextmenu") event.preventDefault();
      if (event.type === "pointerdown") {
        window.clearTimeout(late);
        callbacks.current.onHold(true);
        callbacks.current.onPress();
      } else if (event.type === "pointerup" || event.type === "pointercancel") late = window.setTimeout(release, LATE_CLICK_MS);
      else if (event.type === "click") {
        window.clearTimeout(late);
        release();
      }
    };
    for (const type of PRESS_EVENTS) shield.addEventListener(type, handle);
    return () => {
      window.clearTimeout(late);
      for (const type of PRESS_EVENTS) shield.removeEventListener(type, handle);
    };
  }, []);
  return <div ref={node} aria-hidden data-press-shield="" className="pointer-events-auto fixed inset-0 z-[409] touch-none" />;
}
