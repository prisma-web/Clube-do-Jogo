"use client";

import { useEffect, useState } from "react";
import { COVER_SAMPLE_READ, coverToneOfPixels, smallestCatalogImage, type CoverTone } from "@clube-do-jogo/domain";
import { CATALOG_VARIANTS_ON } from "@/lib/catalog-variants";
import { useHydrated } from "@/hooks/use-hydrated";

const STORAGE_KEY = "clube-do-jogo:cover-tones:v2";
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
  }
}

function sampleSmallest(url: string): Promise<CoverTone | null> {
  const small = CATALOG_VARIANTS_ON ? smallestCatalogImage(url) : url;
  return sample(small).then((tone) => (tone || small === url ? tone : sample(url)));
}

function sample(url: string): Promise<CoverTone | null> {
  return new Promise((resolve) => {
    const image = new Image();
    if (new URL(url, location.href).origin !== location.origin) image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = COVER_SAMPLE_READ.width;
        canvas.height = COVER_SAMPLE_READ.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return resolve(null);
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(coverToneOfPixels(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height));
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export function readCoverTone(url: string): Promise<CoverTone | null> {
  const known = storedTones()[url];
  if (known) return Promise.resolve(known);
  let request = pending.get(url);
  if (!request) {
    request = sampleSmallest(url).then((tone) => {
      if (tone) remember(url, tone);
      return tone;
    });
    pending.set(url, request);
  }
  return request;
}

export function useCoverTones(urls: readonly string[]): Array<CoverTone | null | undefined> {
  const hydrated = useHydrated();
  const key = urls.join("\n");
  const [sampled, setSampled] = useState<Record<string, CoverTone | null>>({});
  useEffect(() => {
    let current = true;
    for (const url of key ? key.split("\n") : []) {
      if (storedTones()[url]) continue;
      void readCoverTone(url).then((tone) => {
        if (current) setSampled((known) => (url in known ? known : { ...known, [url]: tone }));
      });
    }
    return () => {
      current = false;
    };
  }, [key]);
  if (!hydrated) return urls.map(() => undefined);
  return urls.map((url) => storedTones()[url] ?? (url in sampled ? sampled[url] : undefined));
}
