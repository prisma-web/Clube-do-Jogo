import { useState } from 'react';
import { usePathname } from 'expo-router';
import { pageAllowsGates, shouldShowProductUpdate } from '@clube-do-jogo/domain';
import { PRODUCT_UPDATES_PATH, ProductUpdateGate } from '@/areas/home/ProductUpdatesPage';
import { useProductUpdateDigest } from '@/areas/home/product-updates';
import { isProductUpdateAutoOpenEnabled } from '@/platform/config';
import { useGateTurn } from './turn';

export function ProductUpdateTurn() {
  const path = usePathname();
  const { digest } = useProductUpdateDigest();
  const [visit, setVisit] = useState<'before' | 'reading' | 'done'>('before');
  const reading = path === PRODUCT_UPDATES_PATH;
  if (reading && visit === 'before') setVisit('reading');
  if (!reading && visit === 'reading') setVisit('done');
  const due = shouldShowProductUpdate({ loading: digest === null, seen: !digest?.pending, reopenSignal: 0, closedSignal: -1, autoOpenEnabled: isProductUpdateAutoOpenEnabled() });
  const turn = useGateTurn('product-update', due && visit !== 'done' && pageAllowsGates(path));
  return turn && visit === 'before' ? <ProductUpdateGate /> : null;
}
