const PUBLIC = [/^\/entrar$/, /^\/recuperar-senha$/, /^\/verificar$/, /^\/auth\//, /^\/jogos\/[^/]+$/, /^\/perfil\/[^/]+/, /^\/legal\//, /^\/suporte$/, /^\/convite\//];
const DEV_ONLY = /^\/dev\//;

export type SessionGate = 'open' | 'verify' | 'login' | 'home' | 'retry';

export interface GateInput {
  path: string;
  ready: boolean;
  signedIn: boolean;
  mfaPending: boolean;
  sessionUnavailable: boolean;
  dev: boolean;
}

export function sessionGate({ path, ready, signedIn, mfaPending, sessionUnavailable, dev }: GateInput): SessionGate {
  if (!ready) return 'open';
  if (mfaPending) return path === '/verificar' ? 'open' : 'verify';
  if (signedIn) return path === '/entrar' ? 'home' : 'open';
  if (sessionUnavailable && path.startsWith('/convite/')) return 'retry';
  if (PUBLIC.some(pattern => pattern.test(path)) || (dev && DEV_ONLY.test(path))) return 'open';
  return sessionUnavailable ? 'retry' : 'login';
}
