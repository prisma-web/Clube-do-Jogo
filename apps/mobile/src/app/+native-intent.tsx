import { captureAuthRedirect } from '@/areas/auth/auth-session';
import { resolvePath } from '@/lib/nav';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (path.includes('expo-development-client')) return path;
  if (captureAuthRedirect(path)) return '';
  return resolvePath(path);
}
