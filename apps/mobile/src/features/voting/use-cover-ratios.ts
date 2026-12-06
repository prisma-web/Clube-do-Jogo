import { useQueries } from '@tanstack/react-query';
import { Image } from 'expo-image';

async function readCoverRatio(uri: string): Promise<number> {
  try {
    const image = await Image.loadAsync(uri);
    const ratio = image.width > 0 && image.height > 0 ? image.width / image.height : Number.NaN;
    image.release();
    return ratio;
  } catch {
    return Number.NaN;
  }
}

export function useCoverRatios(uris: readonly string[]): ReadonlyMap<string, number | undefined> {
  return useQueries({
    queries: uris.map(uri => ({
      queryKey: ['cover-ratio', uri],
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 30 * 60 * 1000,
      retry: false,
      queryFn: () => readCoverRatio(uri),
    })),
    combine: results => new Map(uris.map((uri, index) => [uri, results[index]?.data] as const)),
  });
}
