import type { Session } from '@supabase/supabase-js';
import { readSessionAssurance, type AuthSession, type CfAuthPort, type DataSupabaseClient } from '@clube-do-jogo/data';
import type { StoredAuthUser } from './session-restore';

export interface SourceSession {
  userId: string;
  email: string | null;
  mfaPending(): Promise<boolean>;
}

export interface AuthSource {
  readonly kind: 'supabase' | 'cloudflare';
  onChange(listener: (session: SourceSession | null, renewal: boolean) => void): () => void;
  onUnavailable(listener: () => void): () => void;
  read(options?: { again?: boolean }): Promise<{ session: SourceSession | null; error: unknown }>;
  bindAppState(): () => void;
  storedUser(): Promise<StoredAuthUser | null>;
  signOut(): Promise<void>;
}

export interface AppStateLike {
  addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
}

const assured = async () => false;

const RENEWALS: ReadonlySet<string> = new Set(['INITIAL_SESSION', 'TOKEN_REFRESHED']);

function cloudflareSession(session: AuthSession | null): SourceSession | null {
  return session ? { userId: session.userId, email: session.email ?? null, mfaPending: assured } : null;
}

export function cloudflareAuthSource(auth: Pick<CfAuthPort, 'onChange' | 'onUnavailable' | 'session' | 'retry' | 'getAccessToken' | 'signOut'>, appState: AppStateLike): AuthSource {
  return {
    kind: 'cloudflare',
    onChange: listener =>
      auth.onChange((event, session) => {
        if (event === 'INITIAL_SESSION' && !session) return;
        listener(cloudflareSession(session), RENEWALS.has(event));
      }),
    onUnavailable: listener => auth.onUnavailable(listener),
    async read(options) {
      try {
        return { session: cloudflareSession(await (options?.again ? auth.retry() : auth.session())), error: null };
      } catch (error) {
        return { session: null, error };
      }
    },
    bindAppState() {
      const subscription = appState.addEventListener('change', state => {
        if (state === 'active') void auth.getAccessToken().catch(() => null);
      });
      return () => subscription.remove();
    },
    storedUser: async () => null,
    signOut: () => auth.signOut('local'),
  };
}

export interface SupabaseSourceDeps {
  bindAppState(client: DataSupabaseClient): () => void;
  storedUser(): Promise<StoredAuthUser | null>;
  signOut(client: DataSupabaseClient): Promise<void>;
}

function supabaseSession(client: DataSupabaseClient, session: Session | null): SourceSession | null {
  if (!session) return null;
  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    mfaPending: async () => (await readSessionAssurance(client, session)) === 'mfa-required',
  };
}

export function supabaseAuthSource(client: DataSupabaseClient, deps: SupabaseSourceDeps): AuthSource {
  return {
    kind: 'supabase',
    onChange(listener) {
      const { data } = client.auth.onAuthStateChange((event, session) => listener(supabaseSession(client, session), RENEWALS.has(event)));
      return () => data.subscription.unsubscribe();
    },
    onUnavailable: () => () => undefined,
    async read() {
      const { data, error } = await client.auth.getSession();
      return { session: error ? null : supabaseSession(client, data.session), error };
    },
    bindAppState: () => deps.bindAppState(client),
    storedUser: () => deps.storedUser(),
    signOut: () => deps.signOut(client),
  };
}
