"use client";

import { useEffect } from "react";
import { SCROLL_SETTLE_MS, sceneMode } from "@/lib/theme-scene";
import { useApp } from "./app-provider";

type NetworkNavigator = Navigator & { connection?: { saveData?: boolean } };

const fireflies = [
  { left: "9vw", top: "18vh", size: 4 },
  { left: "71vw", top: "58vh", size: 3 },
  { left: "34vw", top: "34vh", size: 5 },
  { left: "86vw", top: "22vh", size: 3 },
  { left: "18vw", top: "74vh", size: 3 },
  { left: "58vw", top: "12vh", size: 4 },
] as const;

function useSceneGate() {
  useEffect(() => {
    const root = document.documentElement;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saveData = Boolean((navigator as NetworkNavigator).connection?.saveData);
    let scrolling = false;
    let settle = 0;
    let frame = 0;

    const apply = () => {
      frame = 0;
      const next = sceneMode({
        hidden: document.hidden,
        scrolling,
        scrollY: window.scrollY,
        viewportHeight: window.innerHeight,
        reduceMotion: motionQuery.matches || root.dataset.reduceMotion === "true",
        saveData,
      });
      if (root.dataset.scene !== next) root.dataset.scene = next;
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const onScroll = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        scrolling = false;
        schedule();
      }, SCROLL_SETTLE_MS);
      if (scrolling) return;
      scrolling = true;
      schedule();
    };
    const attributes = new MutationObserver(schedule);

    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    document.addEventListener("visibilitychange", apply);
    motionQuery.addEventListener("change", schedule);
    attributes.observe(root, { attributes: true, attributeFilter: ["data-reduce-motion"] });
    return () => {
      window.clearTimeout(settle);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", apply);
      motionQuery.removeEventListener("change", schedule);
      attributes.disconnect();
      delete root.dataset.scene;
    };
  }, []);
}

export function ThemeScene() {
  const { theme } = useApp();
  useSceneGate();
  if (theme !== "luminous-grove") return null;
  return (
    <div className="theme-effects pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {fireflies.map((firefly) => (
        <i
          key={`${firefly.left}-${firefly.top}`}
          className="grove-firefly"
          style={{ left: firefly.left, top: firefly.top, "--firefly": `${firefly.size}px` } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
