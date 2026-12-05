"use client";

import { useSyncExternalStore } from "react";
import type { createClient } from "@/lib/supabase/client";
import type { Game } from "@/lib/types";

type CardGame = Pick<Game, "id" | "screenshot_urls">;

const known = new Map<string, string | null>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function usable(url: string | null | undefined) {
  const value = url?.trim();
  return value && !value.endsWith("/game-placeholder.svg") ? value : null;
}

export function firstScreenshot(urls: readonly (string | null)[] | null | undefined): string | null {
  for (const url of urls || []) {
    const value = usable(url);
    if (value) return value;
  }
  return null;
}

export function usableCover(url: string | null | undefined): string | null {
  return usable(url);
}

export function cardScreenshot(game: CardGame): string | null | undefined {
  if (Array.isArray(game.screenshot_urls)) return firstScreenshot(game.screenshot_urls);
  return known.has(game.id) ? (known.get(game.id) ?? null) : undefined;
}

function publish() {
  version++;
  listeners.forEach((listener) => listener());
}

export async function loadCardScreenshots(supabase: ReturnType<typeof createClient>, games: readonly CardGame[]) {
  const missing = games
    .filter((game) => cardScreenshot(game) === undefined && !loading.has(game.id))
    .map((game) => game.id);
  if (missing.length === 0) return;
  missing.forEach((id) => loading.add(id));
  try {
    const { data, error } = await supabase.from("games").select("id, screenshot_urls").in("id", missing);
    const rows = new Map((error ? [] : data || []).map((row) => [row.id, row.screenshot_urls]));
    for (const id of missing) known.set(id, firstScreenshot(rows.get(id)));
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
