const ALWAYS_OPEN = [/^\/entrar$/, /^\/recuperar-senha$/, /^\/verificar$/, /^\/auth\//, /^\/legal\//, /^\/suporte$/];
const VISITOR = [/^\/jogos\/[^/]+$/, /^\/perfil\/[^/]+/, /^\/convite\//];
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
  if (signedIn && !mfaPending && path === '/entrar') return 'home';
  if (!ready) return 'open';
  if (mfaPending) return path === '/verificar' ? 'open' : 'verify';
  if (signedIn) return 'open';
  if (ALWAYS_OPEN.some(pattern => pattern.test(path)) || (dev && DEV_ONLY.test(path))) return 'open';
  if (sessionUnavailable) return 'retry';
  return VISITOR.some(pattern => pattern.test(path)) ? 'open' : 'login';
}
