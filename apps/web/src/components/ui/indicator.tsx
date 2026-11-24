"use client";

/**
 * Indicador de seleção de uma barra (tab bar, sidebar, segmented). Move-se como no iOS 26: a borda voltada para o
 * movimento lidera numa mola rápida e a outra segue numa mais macia, então a pílula estica até o item novo e se
 * acomoda. Medido com offsetLeft/offsetTop dentro da própria barra (ignora rolagem e transforms).
 *
 * A barra é o elemento pai do indicador e precisa ser `position: relative`.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { indicatorLead, indicatorTrail, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

function boxWithin(el: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  if (node !== root) {
    const r = root.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    x = b.left - r.left - root.clientLeft;
    y = b.top - r.top - root.clientTop;
  }
  return { l: x, t: y, r: x + el.offsetWidth, b: y + el.offsetHeight };
}

export function SlidingIndicator({
  find,
  watch,
  className,
}: {
  /** O item selecionado dentro da barra (null esconde o indicador). */
  find: (root: HTMLElement) => HTMLElement | null;
  /** Remede (e anima) quando muda: o valor selecionado. */
  watch: unknown;
  className?: string;
}) {
  const l = useMotionValue(0);
  const t = useMotionValue(0);
  const r = useMotionValue(0);
  const b = useMotionValue(0);
  const width = useTransform(() => r.get() - l.get());
  const height = useTransform(() => b.get() - t.get());
  const [shown, setShown] = useState(false);
  const placed = useRef(false);
  const self = useRef<HTMLSpanElement>(null);
  const findRef = useRef(find);
  useLayoutEffect(() => {
    findRef.current = find;
  });

  useLayoutEffect(() => {
    const root = self.current?.parentElement;
    if (!root) return;
    const jump = (box: Box) => {
      l.jump(box.l);
      t.jump(box.t);
      r.jump(box.r);
      b.jump(box.b);
    };
    let target: Box | null = null;
    const place = (move: boolean) => {
      const el = findRef.current(root);
      if (!el) {
        placed.current = false;
        setShown(false);
        return;
      }
      const box = boxWithin(el, root);
      target = box;
      if (!placed.current || !move || prefersReducedMotion()) {
        placed.current = true;
        setShown(true);
        jump(box);
        return;
      }
      const dx = box.l - l.get() || box.r - r.get();
      const dy = box.t - t.get() || box.b - b.get();
      void animate(l, box.l, dx < 0 ? indicatorLead : indicatorTrail);
      void animate(r, box.r, dx > 0 ? indicatorLead : indicatorTrail);
      void animate(t, box.t, dy < 0 ? indicatorLead : indicatorTrail);
      void animate(b, box.b, dy > 0 ? indicatorLead : indicatorTrail);
    };
    // Redimensionar re-posiciona sem animar; a primeira chamada (ao observar) é ignorada.
    const ro = new ResizeObserver(() => {
      const el = findRef.current(root);
      if (!el || !target) return place(false);
      const box = boxWithin(el, root);
      if (box.l !== target.l || box.t !== target.t || box.r !== target.r || box.b !== target.b) place(false);
    });
    place(true);
    ro.observe(root);
    return () => ro.disconnect();
  }, [watch, l, t, r, b]);

  return (
    <motion.span
      ref={self}
      aria-hidden
      className={cn("pointer-events-none absolute left-0 top-0", className)}
      style={{ x: l, y: t, width, height, visibility: shown ? "visible" : "hidden" }}
    />
  );
}
