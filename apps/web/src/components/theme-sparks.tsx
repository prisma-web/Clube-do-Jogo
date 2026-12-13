"use client";

import { useEffect, useRef } from "react";
import { BURST_LAYER, EFFECT_BUDGET, particlePose, resolveTheme, themeBurst, type Burst } from "@clube-do-jogo/domain";
import { prefersReducedMotion } from "@/lib/reduced-motion";

const PRIMARY = ".ui-button-filled";
const SPRITE = 32;

function sprite(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const glow = context.createRadialGradient(SPRITE / 2, SPRITE / 2, 0, SPRITE / 2, SPRITE / 2, SPRITE / 2);
  glow.addColorStop(0, "#ffffff");
  glow.addColorStop(0.35, color);
  glow.addColorStop(1, `${color}00`);
  context.fillStyle = glow;
  context.fillRect(0, 0, SPRITE, SPRITE);
  return canvas;
}

export function ThemeSparks() {
  const layer = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = layer.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const dpr = Math.min(EFFECT_BUDGET.dprCap, window.devicePixelRatio || 1);
    canvas.width = canvas.height = BURST_LAYER * dpr;
    const sprites = new Map<string, HTMLCanvasElement>();
    let frame = 0;

    const spriteOf = (color: string) => {
      const known = sprites.get(color) ?? sprite(color);
      sprites.set(color, known);
      return known;
    };

    const draw = (burst: Burst, progress: number) => {
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, BURST_LAYER, BURST_LAYER);
      for (const particle of burst.particles) {
        const pose = particlePose(particle, burst.shape, burst.fall, progress);
        if (pose.opacity <= 0) continue;
        const size = particle.size * (burst.shape === "spark" ? 1.8 : 1.4) * pose.scale;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.translate(BURST_LAYER / 2 + pose.x, BURST_LAYER / 2 + pose.y);
        context.rotate(pose.angle);
        context.globalAlpha = pose.opacity;
        const height = burst.shape === "spark" ? size / 3 : size;
        context.drawImage(spriteOf(burst.colors[particle.tone]), -size / 2, -height / 2, size, height);
      }
      context.globalAlpha = 1;
    };

    const fire = (x: number, y: number) => {
      const theme = resolveTheme(document.documentElement.dataset.theme);
      const burst = theme && themeBurst(theme);
      if (!burst || prefersReducedMotion()) return;
      cancelAnimationFrame(frame);
      canvas.style.transform = `translate(${x - BURST_LAYER / 2}px, ${y - BURST_LAYER / 2}px)`;
      canvas.style.visibility = "visible";
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / burst.duration);
        draw(burst, progress);
        if (progress < 1) frame = requestAnimationFrame(step);
        else canvas.style.visibility = "hidden";
      };
      frame = requestAnimationFrame(step);
    };

    const clicked = (event: MouseEvent) => {
      const button = event.target instanceof Element ? event.target.closest(PRIMARY) : null;
      if (!button || button.matches(":disabled, [aria-disabled='true']")) return;
      if (event.detail > 0) return fire(event.clientX, event.clientY);
      const box = button.getBoundingClientRect();
      fire(box.left + box.width / 2, box.top + box.height / 2);
    };

    document.addEventListener("click", clicked, true);
    return () => {
      document.removeEventListener("click", clicked, true);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={layer}
      aria-hidden
      className="pointer-events-none invisible fixed left-0 top-0 z-[450]"
      style={{ width: BURST_LAYER, height: BURST_LAYER }}
    />
  );
}
