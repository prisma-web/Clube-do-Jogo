import { createContext, use, type ReactNode } from 'react';
import type { DatabasePort, DataClient, DataPort } from '@clube-do-jogo/data';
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
  dataPort: (clubId: string | null) => DataPort | null;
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

export function account(session: ClientSession): DatabasePort {
  const port = session.dataPort(null);
  if (!port || !session.userId) throw new Error('Entre na sua conta para continuar.');
  return port.database;
}

export function reader(session: Pick<ClientSession, 'dataPort'>, message: string = profileLabels.loadFailedMessage): DatabasePort {
  const port = session.dataPort(null);
  if (!port) throw new Error(message);
  return port.database;
}

export const scopeOf = ({ sessionEpoch, userId, isDemo }: Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>) => [sessionEpoch, isDemo ? 'demo' : (userId ?? 'anon')] as const;
