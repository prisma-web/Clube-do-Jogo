import { createContext, use, useEffect, useRef } from 'react';
import { onTabRetap, type TabRoute } from './main-tabs';

export const CurrentTab = createContext<TabRoute | null>(null);

export function useTabRetap(handler: () => void) {
  const tab = use(CurrentTab);
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => (tab ? onTabRetap(tab, () => latest.current()) : undefined), [tab]);
}
