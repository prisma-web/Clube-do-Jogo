"use client";

import { useEffect, useRef } from "react";
import { isCosmicAmbienceEnabled, setSpaceflightGiantPresence } from "@/lib/cosmic-ambience";
import { bodyCoverage, giantPass, giantPresence, passOffset } from "@/lib/theme-scene";

export function CosmicSpaceflight() {
  const giantRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const giant = giantRef.current;
    if (!giant) return;
    let size = giant.offsetWidth;
    let top = giant.offsetTop;
    let stillLeft: number | null = null;
    const measure = () => {
      size = giant.offsetWidth;
      top = giant.offsetTop;
      stillLeft = null;
    };
    const sample = () => {
      if (document.hidden || !isCosmicAmbienceEnabled()) return;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const animation = giant.getAnimations()[0];
      let left: number;
      if (animation) {
        const progress = animation.effect?.getComputedTiming().progress ?? 0;
        left = passOffset(progress, giantPass(viewportWidth, size));
      } else {
        stillLeft ??= giant.getBoundingClientRect().left;
        left = stillLeft;
      }
      setSpaceflightGiantPresence(
        giantPresence(bodyCoverage({ left, top, size, viewportWidth, viewportHeight })),
      );
    };
    sample();
    const timer = window.setInterval(sample, 500);
    window.addEventListener("resize", measure, { passive: true });
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      setSpaceflightGiantPresence(0);
    };
  }, []);

  return (
    <div
      className="spaceflight-scene pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      <div className="spaceflight-stars" />
      <span className="spaceflight-body spaceflight-drifting-asteroid" />
      <span className="spaceflight-body spaceflight-ember-world" />
      <span ref={giantRef} className="spaceflight-body spaceflight-ocean-giant" />
      <span className="spaceflight-body spaceflight-copper-world" />
      <span className="spaceflight-body spaceflight-distant-moon" />
      <span className="spaceflight-streak spaceflight-streak-a" />
      <span className="spaceflight-streak spaceflight-streak-b" />
      <span className="spaceflight-streak spaceflight-streak-c" />
    </div>
  );
}
