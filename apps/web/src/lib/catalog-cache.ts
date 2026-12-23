import { unstable_cache } from "next/cache";
import { cfBackend } from "./cf-backend";
import { localDevelopment } from "./local-preview";

export const CATALOG_CACHE_TAG = "catalog";
const CLUB_DATABASE = cfBackend?.dataApiUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

export interface SharedFor {
  freshSeconds: number;
  oldestSeconds: number;
}

export async function sharedCatalogRead<T>(name: string, key: readonly unknown[], { freshSeconds, oldestSeconds }: SharedFor, read: () => Promise<T>): Promise<T> {
  if (localDevelopment()) return read();
  let reading: Promise<{ at: number; value: T }> | undefined;
  const readOnce = () => (reading ??= read().then((value) => ({ at: Date.now(), value })));
  const held = await unstable_cache(readOnce, [name, CLUB_DATABASE, JSON.stringify(key)], { revalidate: freshSeconds, tags: [CATALOG_CACHE_TAG] })();
  return (Date.now() - held.at <= oldestSeconds * 1000 ? held : await readOnce()).value;
}
