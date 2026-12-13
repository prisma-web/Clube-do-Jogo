import { assuranceOfSession } from '@clube-do-jogo/data';
import type { Session } from '@supabase/supabase-js';

export const SPLASH_DEADLINE_MS = 2_000;

export interface StoredAuthUser {
  userId: string;
  assured: boolean;
}

export function authStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
}

function sessionShape(value: unknown): Pick<Session, 'access_token' | 'refresh_token' | 'user'> | null {
  if (!value || typeof value !== 'object') return null;
  const wrapped = (value as { currentSession?: unknown }).currentSession;
  const session = (wrapped && typeof wrapped === 'object' ? wrapped : value) as Partial<Session>;
  if (typeof session.access_token !== 'string' || !session.access_token) return null;
  if (typeof session.refresh_token !== 'string' || !session.refresh_token) return null;
  if (!session.user || typeof session.user.id !== 'string' || !session.user.id) return null;
  return { access_token: session.access_token, refresh_token: session.refresh_token, user: session.user };
}

export function readStoredAuthUser(raw: string | null | undefined): StoredAuthUser | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const session = sessionShape(parsed);
  if (!session) return null;
  return { userId: session.user.id, assured: assuranceOfSession(session) === 'assured' };
}

export function canRestoreOptimistically(stored: StoredAuthUser | null, hasSnapshot: boolean, alreadyStarted: boolean): stored is StoredAuthUser {
  return Boolean(stored?.assured) && hasSnapshot && !alreadyStarted;
}

export function isTransientSignOut(currentUserId: string | null, isDemo: boolean, stored: StoredAuthUser | null): boolean {
  return Boolean(currentUserId) && !isDemo && stored?.userId === currentUserId;
}
