import { useSyncExternalStore } from 'react';
import { holdList } from './hold-list';
import { holdWheel } from './hold-wheel';
import { alertBox, menuBox, popoverBox, sheetsShown } from './overlayStore';

export function anyLayerOpen(): boolean {
  return sheetsShown.get() > 0 || Boolean(alertBox.get()?.open || menuBox.get()?.open || popoverBox.get()?.open) || holdList.isOpen() || holdWheel.isOpen();
}

const sources = [sheetsShown.subscribe, alertBox.subscribe, menuBox.subscribe, popoverBox.subscribe, holdList.subscribe, holdWheel.subscribe];

function subscribe(listener: () => void) {
  const stops = sources.map((source) => source(listener));
  return () => stops.forEach((stop) => stop());
}

export const useAnyLayerOpen = () => useSyncExternalStore(subscribe, anyLayerOpen);
