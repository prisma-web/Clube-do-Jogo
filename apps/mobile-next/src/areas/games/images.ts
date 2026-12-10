import type { GameMugshot } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';

export function resolvedImages(list: readonly (string | null | undefined)[]): string[] {
  return list.flatMap((src) => {
    const url = imageUrl(src);
    return url ? [url] : [];
  });
}

export function resolvedMugshots(list: readonly GameMugshot[] | undefined): GameMugshot[] {
  return (list ?? []).flatMap((mugshot) => {
    const url = imageUrl(mugshot.image_url);
    return url ? [{ ...mugshot, image_url: url }] : [];
  });
}
