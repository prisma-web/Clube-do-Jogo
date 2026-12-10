import { appPath } from '../../lib/nav-intent';

const CALLBACK_PATH = '/auth/callback';

let session: { captured: string | null } | null = null;

export function authCallbackPath(url: string): string | null {
  const path = appPath(url);
  return path && path.split('?')[0] === CALLBACK_PATH ? path : null;
}

export function beginAuthSession(): void {
  session = { captured: null };
}

export function captureAuthRedirect(url: string): boolean {
  if (!session) return false;
  const path = authCallbackPath(url);
  if (!path) return false;
  session.captured ??= path;
  return true;
}

export function endAuthSession(result: { type: string; url?: string }): string | null {
  const captured = session?.captured ?? null;
  session = null;
  return (result.type === 'success' && result.url ? authCallbackPath(result.url) : null) ?? captured;
}
