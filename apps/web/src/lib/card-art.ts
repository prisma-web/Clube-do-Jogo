"use client";

import { useSyncExternalStore } from "react";
import { firstUsableScreenshot } from "@clube-do-jogo/domain";
import type { DataClient } from "@clube-do-jogo/data";
import type { Game } from "@/lib/types";

type CardGame = Pick<Game, "id" | "screenshot_urls">;

const known = new Map<string, string | null>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

export function cardScreenshot(game: CardGame): string | null | undefined {
  if (Array.isArray(game.screenshot_urls)) return firstUsableScreenshot(game.screenshot_urls);
  return known.has(game.id) ? (known.get(game.id) ?? null) : undefined;
}

function publish() {
  version++;
  listeners.forEach((listener) => listener());
}

export async function loadCardScreenshots(dataClient: DataClient, isDemo: boolean, games: readonly CardGame[]) {
  const missing = games
    .filter((game) => cardScreenshot(game) === undefined && !loading.has(game.id))
    .map((game) => game.id);
  if (missing.length === 0) return;
  missing.forEach((id) => loading.add(id));
  try {
    const found = await dataClient.readGameScreenshots({ isDemo, gameIds: missing });
    for (const id of missing) known.set(id, firstUsableScreenshot(found.get(id)));
  } catch {
    for (const id of missing) known.set(id, null);
  } finally {
    missing.forEach((id) => loading.delete(id));
    publish();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCardScreenshotsVersion() {
  return useSyncExternalStore(subscribe, () => version, () => version);
}

const preloaded = new Set<string>();

export function preloadImage(src: string | null | undefined) {
  if (!src || preloaded.has(src) || typeof Image === "undefined") return;
  preloaded.add(src);
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  void image.decode?.().catch(() => {});
}
