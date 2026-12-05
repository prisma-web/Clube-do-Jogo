const FALLBACK_COVER_URL = 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=400&q=80';

export function gameCoverUrl(imageUrl?: string | null): string {
  return imageUrl?.trim() ? imageUrl : FALLBACK_COVER_URL;
}

const PLACEHOLDER_IMAGE = '/game-placeholder.svg';

export function usableImageUrl(url: string | null | undefined): string | null {
  const value = url?.trim();
  return value && !value.endsWith(PLACEHOLDER_IMAGE) ? value : null;
}

export function firstUsableScreenshot(urls: readonly (string | null | undefined)[] | null | undefined): string | null {
  for (const url of urls ?? []) {
    const value = usableImageUrl(url);
    if (value) return value;
  }
  return null;
}
