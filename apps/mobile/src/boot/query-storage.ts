import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import { createMMKV } from 'react-native-mmkv';
import type { CacheStorage } from '@clube-do-jogo/client';

const store = createMMKV({ id: 'clube-do-jogo.queries' });

export const queryCacheStorage: CacheStorage = {
  getItem: (key) => store.getString(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: (key) => void store.remove(key),
};

export const queryCacheBuster = `${Application.nativeApplicationVersion ?? '0'}:${Application.nativeBuildVersion ?? '0'}:${Updates.updateId ?? 'embedded'}`;
