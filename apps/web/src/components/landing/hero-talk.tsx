"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { nextTalk } from "@/lib/landing";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { talks } from "./landing-data";

const CYCLE_MS = 10_800;
const CLEARANCE = 12;
const SPOTS = [
  { side: "left", top: 64, delay: 0 },
  { side: "left", top: 122, delay: 1.2 },
  { side: "right", top: 214, delay: 2.6 },
  { side: "right", top: 470, delay: 4 },
  { side: "left", top: 540, delay: 5.4 },
] as const;

const apart = (a: DOMRect, b: DOMRect) =>
  a.right + CLEARANCE <= b.left || b.right + CLEARANCE <= a.left || a.bottom + CLEARANCE <= b.top || b.bottom + CLEARANCE <= a.top;

function textBoxes(element: Element): DOMRect[] {
  const range = document.createRange();
  range.selectNodeContents(element);
  return [...range.getClientRects()];
}

function fitTalk(talk: HTMLElement) {
  const stage = talk.parentElement;
  const copy = stage?.parentElement?.querySelector(".lp-hero-copy");
  if (!stage || !copy) return;
  const base = stage.getBoundingClientRect();
  const phone = stage.querySelector(".lp-phone");
  const blocked = [
    ...[...copy.querySelectorAll("h1, p")].flatMap(textBoxes),
    ...[...copy.querySelectorAll(".lp-acts > a")].map((link) => link.getBoundingClientRect()),
    ...(phone ? [phone.getBoundingClientRect()] : []),
  ];
  const edge = document.documentElement.clientWidth - CLEARANCE;
  for (const say of talk.querySelectorAll<HTMLElement>(".lp-say")) {
    const box = new DOMRect(base.left + say.offsetLeft, base.top + say.offsetTop, say.offsetWidth, say.offsetHeight);
    const fits = box.left >= CLEARANCE && box.right <= edge && blocked.every((other) => apart(box, other));
    say.dataset.fits = String(fits);
    if (fits) blocked.push(box);
  }
}

export function HeroTalk() {
  const [turn, setTurn] = useState({ talk: 0, tick: 0 });
  const talk = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setTurn((current) => ({ talk: nextTalk(current.talk, talks.length), tick: current.tick + 1 }));
    }, CYCLE_MS);
    return () => window.clearInterval(timer);
  }, []);

  useLayoutEffect(() => {
    const element = talk.current;
    const row = element?.parentElement?.parentElement;
    if (!element || !row) return;
    const fit = () => fitTalk(element);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    for (const child of row.children) observer.observe(child);
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [turn.tick]);

  const lines = talks[turn.talk];
  return (
    <div ref={talk} key={turn.tick} className="lp-wide" data-talk={turn.talk}>
      {SPOTS.map((spot, index) =>
        lines[index] ? (
          <span key={index} className="lp-say" data-side={spot.side} data-fits="false" style={{ top: spot.top, animationDelay: `${spot.delay}s` }}>
            <i style={{ background: lines[index].color }} />
            {lines[index].text}
          </span>
        ) : null,
      )}
    </div>
  );
}
