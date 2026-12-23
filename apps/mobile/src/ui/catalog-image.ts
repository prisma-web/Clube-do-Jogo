import { useState } from 'react';
import { PixelRatio } from 'react-native';
import { catalogImageFor } from '@clube-do-jogo/domain';

const VARIANTS_ON = process.env.EXPO_PUBLIC_CATALOG_VARIANTS !== '0';

export function catalogSource(url: string, width: number): string {
  return VARIANTS_ON ? catalogImageFor(url, width, PixelRatio.get()) : url;
}

export function useCatalogSource(url: string | null, width: number) {
  const [failed, setFailed] = useState<string | null>(null);
  const source = url && failed !== url ? catalogSource(url, width) : url;
  const fallBack = () => {
    if (source === url) return false;
    setFailed(url);
    return true;
  };
  return { source, fallBack };
}
