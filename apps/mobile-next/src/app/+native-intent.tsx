import { resolvePath } from '@/lib/nav';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (path.includes('expo-development-client')) return path;
  return resolvePath(path);
}
