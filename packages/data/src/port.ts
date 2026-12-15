import { watchChanges, type ChangeBinding, type ChangeListener } from './realtime';
import type { DataSupabaseClient } from './supabase';

export interface AuthSession {
  userId: string;
  accessToken: string;
  expiresAt: number | null;
  email?: string | null;
}

export type AuthChangeEvent =
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED'
  | 'PASSWORD_RECOVERY'
  | 'MFA_CHALLENGE_VERIFIED';

export type SignOutScope = 'local' | 'global' | 'others';

export interface AuthPort {
  session(): Promise<AuthSession | null>;
  verifiedUserId(): Promise<string | null>;
  onChange(listener: (event: AuthChangeEvent, session: AuthSession | null) => void): () => void;
  signOut(scope?: SignOutScope): Promise<void>;
}

export interface RealtimePort {
  watch(bindings: readonly ChangeBinding[], listener: ChangeListener): () => void;
}

export type DatabasePort = Pick<DataSupabaseClient, 'from' | 'rpc' | 'schema'>;

export interface DataPort {
  readonly auth: AuthPort;
  readonly realtime: RealtimePort;
  readonly database: DatabasePort;
  readonly databaseSleeps?: boolean;
}

type SupabaseSession = {
  access_token: string;
  expires_at?: number;
  user: { id: string; email?: string | null };
} | null;

function toAuthSession(session: SupabaseSession): AuthSession | null {
  if (!session) return null;
  return {
    userId: session.user.id,
    accessToken: session.access_token,
    expiresAt: session.expires_at ?? null,
    ...(session.user.email ? { email: session.user.email } : {}),
  };
}

export function createSupabaseAuthPort(client: DataSupabaseClient): AuthPort {
  return {
    async session() {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return toAuthSession(data.session);
    },
    async verifiedUserId() {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      return data.user?.id ?? null;
    },
    onChange(listener) {
      const { data } = client.auth.onAuthStateChange((event, session) => listener(event as AuthChangeEvent, toAuthSession(session)));
      return () => data.subscription.unsubscribe();
    },
    async signOut(scope = 'local') {
      const { error } = await client.auth.signOut({ scope });
      if (error) throw error;
    },
  };
}

export function createSupabaseRealtimePort(client: DataSupabaseClient): RealtimePort {
  return { watch: (bindings, listener) => watchChanges(client, bindings, listener) };
}

const supabasePorts = new WeakMap<DataSupabaseClient, DataPort>();

export function createSupabaseDataPort(client: DataSupabaseClient): DataPort {
  const known = supabasePorts.get(client);
  if (known) return known;
  const port: DataPort = {
    auth: createSupabaseAuthPort(client),
    realtime: createSupabaseRealtimePort(client),
    database: client,
  };
  supabasePorts.set(client, port);
  return port;
}
