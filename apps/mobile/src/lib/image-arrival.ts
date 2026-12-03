export const IMAGE_ARRIVAL_MS = 150;
const SEEN_LIMIT = 1500;

export type ImageArrivals = {
  transitionFor(uri: string | null | undefined): number;
  markShown(uri: string | null | undefined): void;
};

export function createImageArrivals(limit = SEEN_LIMIT): ImageArrivals {
  const seen = new Set<string>();
  return {
    transitionFor: uri => (uri && !seen.has(uri) ? IMAGE_ARRIVAL_MS : 0),
    markShown(uri) {
      if (!uri || seen.has(uri)) return;
      seen.add(uri);
      if (seen.size > limit) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) seen.delete(oldest);
      }
    },
  };
}

const arrivals = createImageArrivals();

export function imageArrival(uri: string | null | undefined): { transition: number; onDisplay: () => void } {
  return { transition: arrivals.transitionFor(uri), onDisplay: () => arrivals.markShown(uri) };
}
