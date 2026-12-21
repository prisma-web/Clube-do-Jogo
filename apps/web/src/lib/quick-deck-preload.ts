"use client";

import { CARD_BACK_ART, CARD_BACK_MARK, CARD_BUBBLE, CARD_BUTTONS } from "@/components/quick-card/card-back-art";

const FONT_WEIGHTS = [400, 600, 700, 850, 900] as const;
let chrome: Promise<void> | null = null;

function cssUrl(value: string) {
  return /^url\("(.*)"\)$/.exec(value)?.[1] ?? null;
}

function decode(src: string) {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  return image.decode().catch(() => undefined);
}

function loadFonts() {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const style = getComputedStyle(document.documentElement);
  const families = [style.getPropertyValue("--font-body"), style.getPropertyValue("--font-display")]
    .map((value) => value.trim())
    .filter((value, index, all) => value && all.indexOf(value) === index);
  return Promise.all(
    families.flatMap((family) => FONT_WEIGHTS.map((weight) => document.fonts.load(`${weight} 16px ${family}`).catch(() => []))),
  ).then(() => document.fonts.ready.then(() => undefined));
}

export function preloadDeckChrome(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  chrome ||= Promise.all([
    loadFonts(),
    ...[CARD_BACK_ART, CARD_BACK_MARK, CARD_BUBBLE, ...CARD_BUTTONS].map(cssUrl).flatMap((src) => (src ? [decode(src)] : [])),
  ]).then(() => undefined);
  return chrome;
}
