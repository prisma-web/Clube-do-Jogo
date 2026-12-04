import { captureNavIntent, currentAppPath } from '@/lib/nav-intent';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  captureNavIntent(path);
  return currentAppPath(path);
}
