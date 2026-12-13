import { useSyncExternalStore } from 'react';
import type { TabRoute } from './main-tabs';

export const TAB_FREEZE_IDLE_MS = 1000;

type Listener = () => void;

const listeners = new Set<Listener>();
let prepared: TabRoute | null = null;
let onScreen: TabRoute | null = null;
let pendingScreen: TabRoute | null = null;
let screenFrame = 0;
let screenTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function prepareTab(tab: TabRoute | null) {
  if (prepared === tab) return;
  prepared = tab;
  emit();
}

export function preparedTab(): TabRoute | null {
  return prepared;
}

function applyScreen() {
  screenFrame = 0;
  screenTimer = null;
  if (onScreen === pendingScreen) return;
  onScreen = pendingScreen;
  emit();
}

export function publishTabOnScreen(tab: TabRoute | null) {
  pendingScreen = tab;
  if (screenFrame || screenTimer) return;
  if (typeof requestAnimationFrame !== 'function') return applyScreen();
  screenFrame = requestAnimationFrame(() => {
    screenFrame = 0;
    screenTimer = setTimeout(applyScreen, 0);
  });
}

export function useTabPrepared(tab: string): boolean {
  return useSyncExternalStore(subscribe, () => prepared === tab);
}

export function useTabOnScreen(tab: TabRoute): boolean {
  return useSyncExternalStore(subscribe, () => onScreen === tab);
}

export type FreezeStep = 'thaw' | 'freeze-when-idle' | null;

export function freezeStep({ awake, frozen }: { awake: boolean; frozen: boolean }): FreezeStep {
  if (awake) return frozen ? 'thaw' : null;
  return frozen ? null : 'freeze-when-idle';
}
