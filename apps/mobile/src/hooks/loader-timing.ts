export const LOADER_DELAY_MS = 400;
export const LOADER_MIN_MS = 500;

export type LoaderPlan = { shown: boolean; recheckIn: number | null };

export function planLoader({ pending, shown, pendingSince, shownSince, now, delay = LOADER_DELAY_MS, min = LOADER_MIN_MS }: {
  pending: boolean;
  shown: boolean;
  pendingSince: number;
  shownSince: number;
  now: number;
  delay?: number;
  min?: number;
}): LoaderPlan {
  if (pending && !shown) {
    const waited = now - pendingSince;
    return waited >= delay ? { shown: true, recheckIn: null } : { shown: false, recheckIn: delay - waited };
  }
  if (!pending && shown) {
    const visible = now - shownSince;
    return visible >= min ? { shown: false, recheckIn: null } : { shown: true, recheckIn: min - visible };
  }
  return { shown, recheckIn: null };
}

export type LoaderRegistry = {
  enter(id: number): void;
  leave(id: number): void;
  first(): number | null;
  subscribe(listener: () => void): () => void;
};

export function createLoaderRegistry(): LoaderRegistry {
  const active: number[] = [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(listener => listener());
  return {
    enter(id) {
      if (active.includes(id)) return;
      active.push(id);
      emit();
    },
    leave(id) {
      const index = active.indexOf(id);
      if (index < 0) return;
      active.splice(index, 1);
      emit();
    },
    first: () => active[0] ?? null,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
