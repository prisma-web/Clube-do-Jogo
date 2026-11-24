"use client";

import { useEffect, useState } from "react";
import { coverTone, type CoverTone } from "@clube-do-jogo/domain";

// Reads a cover's tone in the browser: the image is drawn into a 24×32 canvas and its pixels
// summarized (packages/domain/src/cover-tone.ts). Same-origin covers always work; remote ones
// need CORS on their host (catalog media bucket, IGDB). Without it the read fails quietly and
// the backdrop shows that cover untinted. Results are kept in memory and in localStorage.

const STORAGE_KEY = "clube-do-jogo:cover-tones:v1";
const STORED_MAX = 200;
const pending = new Map<string, Promise<CoverTone | null>>();
let stored: Record<string, CoverTone> | null = null;

function storedTones() {
  if (stored) return stored;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") as Record<string, CoverTone>;
  } catch {
    stored = {};
  }
  return stored;
}

function remember(url: string, tone: CoverTone) {
  const tones = storedTones();
  tones[url] = tone;
  const keys = Object.keys(tones);
  for (const key of keys.slice(0, Math.max(0, keys.length - STORED_MAX))) delete tones[key];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tones));
  } catch {
    // Storage full or blocked: the memory cache still serves this visit.
  }
}

function sample(url: string): Promise<CoverTone | null> {
  return new Promise((resolve) => {
    const image = new Image();
    if (new URL(url, location.href).origin !== location.origin) image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 32;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return resolve(null);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(coverTone(context.getImageData(0, 0, canvas.width, canvas.height).data));
      } catch {
        resolve(null); // a tainted canvas: the host sends no CORS header
      }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** The tone of one cover; `null` when it cannot be read. */
export function readCoverTone(url: string): Promise<CoverTone | null> {
  const known = storedTones()[url];
  if (known) return Promise.resolve(known);
  let request = pending.get(url);
  if (!request) {
    request = sample(url).then((tone) => {
      if (tone) remember(url, tone);
      return tone;
    });
    pending.set(url, request);
  }
  return request;
}

/**
 * Tones of several covers, in order. `undefined` while any is still being read, so a caller can
 * reveal everything at once instead of tinting covers one by one.
 */
export function useCoverTones(urls: readonly string[]): Array<CoverTone | null> | undefined {
  const key = urls.join("\n");
  const [result, setResult] = useState<{ key: string; tones: Array<CoverTone | null> }>();
  useEffect(() => {
    let current = true;
    const list = key ? key.split("\n") : [];
    void Promise.all(list.map(readCoverTone)).then((tones) => {
      if (current) setResult({ key, tones });
    });
    return () => {
      current = false;
    };
  }, [key]);
  return result?.key === key ? result.tones : undefined;
}
