import * as Application from 'expo-application';
import { Paths } from 'expo-file-system';
import * as Updates from 'expo-updates';
import { createMMKV } from 'react-native-mmkv';
import type { CacheStorage, IdleScheduler } from '@clube-do-jogo/client';

const store = createMMKV({ id: 'clube-do-jogo.queries', path: decodeURIComponent(Paths.cache.uri.replace(/^file:\/\//, '')) });

export const queryCacheStorage: CacheStorage = {
  getItem: (key) => store.getString(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: (key) => void store.remove(key),
  keys: () => store.getAllKeys(),
};

export const queryCacheBuster = `${Application.nativeApplicationVersion ?? '0'}:${Application.nativeBuildVersion ?? '0'}:${Updates.updateId ?? 'embedded'}`;

export const queryCacheIdle: IdleScheduler = (run) => {
  const id = requestIdleCallback(run, { timeout: 5_000 });
  return () => cancelIdleCallback(id);
};
