import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import type { ProductUpdateDigest } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { nativeStorage } from '@/platform/storage';
import { identityScope } from '@/state/identity-scope';
import { updateSource } from '@/updates/apk-update';
import {
  createInstalledProductUpdateStore,
  loadInstalledProductUpdates,
  markProductUpdateSeen,
  readProductUpdateDigest,
  resolveProductUpdateSource,
  type InstalledProductUpdates,
  type SeenKey,
} from './product-update-release';

const source = resolveProductUpdateSource({
  updateSource,
  extra: Constants.expoConfig?.extra,
  installedVersion: Application.nativeApplicationVersion,
});
const store = source ? createInstalledProductUpdateStore(() => loadInstalledProductUpdates(source, { storage: nativeStorage, fetch }), AppState) : null;
const nothing = () => null;
const noSubscription = () => () => {};

export function useInstalledProductUpdates(): InstalledProductUpdates | null {
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.get ?? nothing, store?.get ?? nothing);
}

const seenKeyFor =
  (scope: string): SeenKey =>
  (key) =>
    `${key}/${scope}`;

export function useProductUpdateDigest(): { digest: ProductUpdateDigest | null; markSeen: () => void } {
  const installed = useInstalledProductUpdates();
  const { userId, isDemo } = useApp();
  const scope = userId ? identityScope(userId, isDemo, 0) : null;
  const [digest, setDigest] = useState<ProductUpdateDigest | null>(null);
  useEffect(() => {
    if (!installed || !scope) return;
    let active = true;
    void readProductUpdateDigest(installed, nativeStorage, seenKeyFor(scope)).then((next) => {
      if (active) setDigest(next);
    });
    return () => {
      active = false;
    };
  }, [installed, scope]);
  return {
    digest: installed && scope ? digest : null,
    markSeen: () => {
      if (digest && scope) void markProductUpdateSeen(digest, nativeStorage, seenKeyFor(scope)).catch(() => {});
    },
  };
}
