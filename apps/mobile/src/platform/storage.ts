import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

export interface NativeStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function createNativeStorage(adapter: NativeStorage): NativeStorage {
  return {
    getItem: key => adapter.getItem(key),
    setItem: (key, value) => adapter.setItem(key, value),
    removeItem: key => adapter.removeItem(key),
  };
}

export const nativeStorage: NativeStorage = createNativeStorage({
  getItem: key => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: key => AsyncStorage.removeItem(key),
});

export const nativeStorageKeys = (): Promise<readonly string[]> => AsyncStorage.getAllKeys();

const KEYCHAIN_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const keychainKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

const keychainStorage: NativeStorage = {
  getItem: key => SecureStore.getItemAsync(keychainKey(key), KEYCHAIN_OPTIONS),
  setItem: (key, value) => SecureStore.setItemAsync(keychainKey(key), value, KEYCHAIN_OPTIONS),
  removeItem: key => SecureStore.deleteItemAsync(keychainKey(key), KEYCHAIN_OPTIONS),
};

function createSessionStorage(secure: NativeStorage, legacy: NativeStorage): NativeStorage {
  const queues = new Map<string, Promise<unknown>>();
  const serial = <T>(key: string, task: () => Promise<T>): Promise<T> => {
    const run = (queues.get(key) ?? Promise.resolve()).then(task);
    const settled = run.catch(() => undefined);
    queues.set(key, settled);
    void settled.then(() => {
      if (queues.get(key) === settled) queues.delete(key);
    });
    return run;
  };
  const installMark = (key: string) => `${key}:in-keychain`;
  const isMarked = async (key: string) => (await legacy.getItem(installMark(key))) !== null;
  const mark = (key: string) => legacy.setItem(installMark(key), '1');
  const unmark = (key: string) => legacy.removeItem(installMark(key));

  const dropPlain = (key: string) => legacy.removeItem(key).catch(() => undefined);

  const migrate = async (key: string, old: string) => {
    try {
      await secure.setItem(key, old);
      if ((await secure.getItem(key)) !== old) return;
      await mark(key);
    } catch {
      return;
    }
    await dropPlain(key);
  };

  return {
    getItem: key =>
      serial(key, async () => {
        const marked = await isMarked(key);
        const stored = marked ? await secure.getItem(key) : null;
        if (stored !== null) {
          await dropPlain(key);
          return stored;
        }
        const old = await legacy.getItem(key);
        if (old !== null) await migrate(key, old);
        else if (!marked) await secure.removeItem(key).catch(() => undefined);
        return old;
      }),
    setItem: (key, value) =>
      serial(key, async () => {
        try {
          await secure.setItem(key, value);
        } catch (error) {
          if ((await legacy.getItem(key)) === null) throw error;
          await unmark(key);
          await legacy.setItem(key, value);
          return;
        }
        await mark(key);
        await dropPlain(key);
      }),
    removeItem: key =>
      serial(key, async () => {
        try {
          await legacy.removeItem(key);
          await unmark(key);
        } finally {
          await secure.removeItem(key);
        }
      }),
  };
}

export const secureSessionStorage: NativeStorage = createSessionStorage(keychainStorage, nativeStorage);
