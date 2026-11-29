import type { NativeStorage } from '@/platform/storage';

export type RetrospectiveFlag = 'onboarding-seen' | 'banner-dismissed';

export function retrospectiveFlagKey(flag: RetrospectiveFlag, year: number): string {
  return `retrospective-${flag}-${year}`;
}

export async function readRetrospectiveFlag(storage: Pick<NativeStorage, 'getItem'>, key: string): Promise<boolean> {
  try {
    return (await storage.getItem(key)) === '1';
  } catch {
    return false;
  }
}

export function writeRetrospectiveFlag(storage: Pick<NativeStorage, 'setItem'>, key: string): Promise<void> {
  return storage.setItem(key, '1').catch(() => {});
}
