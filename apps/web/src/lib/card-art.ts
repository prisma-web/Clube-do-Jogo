"use client";

import { useSyncExternalStore } from "react";

const KEEP_DECODED = 16;
const ratios = new Map<string, number | null>();
const decoded = new Map<string, HTMLImageElement>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

export function coverRatio(src: string | null): number | null | undefined {
  if (!src) return null;
  return ratios.has(src) ? (ratios.get(src) ?? null) : undefined;
}

function publish() {
  version++;
  listeners.forEach((listener) => listener());
}

function settle(src: string, ratio: number | null, image: HTMLImageElement) {
  loading.delete(src);
  ratios.set(src, ratio);
  decoded.set(src, image);
  while (decoded.size > KEEP_DECODED) decoded.delete(decoded.keys().next().value!);
  publish();
}

export function measureCovers(sources: readonly (string | null)[]) {
  if (typeof Image === "undefined") return;
  for (const src of sources) {
    if (!src || ratios.has(src) || loading.has(src)) continue;
    const image = new Image();
    loading.add(src);
    image.decoding = "async";
    image.src = src;
    const measured = () => (image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : null);
    image
      .decode()
      .then(() => settle(src, measured(), image))
      .catch(() => settle(src, null, image));
  }
}

function subscribeCoverRatios(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCoverRatiosVersion() {
  return useSyncExternalStore(subscribeCoverRatios, () => version, () => version);
}
