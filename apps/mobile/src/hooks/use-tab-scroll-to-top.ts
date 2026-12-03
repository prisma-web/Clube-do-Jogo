import { useMemo, useRef, type RefObject } from 'react';
import { useScrollToTop } from 'expo-router';
import { useSwipePanelActive } from '@/components/SwipeTabs';

type Scrollable = NonNullable<Parameters<typeof useScrollToTop>[0]['current']>;

export function useTabScrollToTop<T extends Scrollable>(): RefObject<T | null> {
  const active = useSwipePanelActive();
  const list = useRef<T | null>(null);
  const target = useMemo<RefObject<T | null>>(() => ({
    get current() {
      return active ? list.current : null;
    },
    set current(node) {
      list.current = node;
    },
  }), [active]);
  useScrollToTop(target as Parameters<typeof useScrollToTop>[0]);
  return list;
}
