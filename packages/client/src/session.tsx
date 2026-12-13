import { createContext, use, type ReactNode } from 'react';
import { createSupabaseDataPort, type DataClient, type DataPort, type DataSupabaseClient } from '@clube-do-jogo/data';
import { profileLabels } from '@clube-do-jogo/domain';

export interface Toast {
  message: string;
  undo?: () => void;
  tone?: 'error';
  achievement?: { game: string; image: string | null };
}

export interface ClientSession {
  ready: boolean;
  userId: string | null;
  isDemo: boolean;
  sessionEpoch: number;
  dataClient: DataClient;
  supabase: () => DataSupabaseClient | null;
  clubSupabase: (clubId: string) => DataSupabaseClient | null;
  dataPort?: (clubId: string | null) => DataPort | null;
  newId: () => string;
  notify: { show: (toast: Toast) => void; dismiss: () => void };
}

const Session = createContext<ClientSession | null>(null);

export function ClientProvider({ value, children }: { value: ClientSession; children: ReactNode }) {
  return <Session value={value}>{children}</Session>;
}

export function useClientSession(): ClientSession {
  const value = use(Session);
  if (!value) throw new Error('ClientProvider is missing.');
  return value;
}

export function account(session: ClientSession): DataSupabaseClient {
  const client = (portOf(session)?.database as DataSupabaseClient | undefined) ?? null;
  if (!client || !session.userId) throw new Error('Entre na sua conta para continuar.');
  return client;
}

export function reader(session: ClientSession): DataSupabaseClient {
  const client = (portOf(session)?.database as DataSupabaseClient | undefined) ?? null;
  if (!client) throw new Error(profileLabels.loadFailedMessage);
  return client;
}

export function portOf(
  session: Pick<ClientSession, 'dataPort'> & Partial<Pick<ClientSession, 'supabase' | 'clubSupabase'>>,
  clubId: string | null = null,
): DataPort | null {
  if (session.dataPort) return session.dataPort(clubId);
  const client = clubId ? session.clubSupabase?.(clubId) : session.supabase?.();
  return client ? createSupabaseDataPort(client) : null;
}

export const scopeOf = ({ sessionEpoch, userId, isDemo }: Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>) => [sessionEpoch, isDemo ? 'demo' : (userId ?? 'anon')] as const;
