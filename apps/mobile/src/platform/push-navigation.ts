import { DEFAULT_APP_ROUTE, type PushNavIntent } from '../lib/nav-intent';
import type { NativeNotificationResponse } from './push-controller';

const SECTION_QUERY = /^\?section=(timeline|progress|notes)$/;
const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

function safeDecode(value: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(value);
  } catch {
    return null;
  }
  return id && !/[\u0000-\u001f\u007f/]/.test(id) && id !== '..' && id !== '.' ? id : null;
}

export type PushDestinationExists = {
  game(id: string): Promise<boolean>;
  profile(id: string): Promise<boolean>;
};

function dynamicIntent(pathname: string): PushNavIntent | null {
  const cycle = pathname.match(/^\/ciclos\/(\d{4}-\d{2})$/);
  if (cycle) return { pathname: '/(app)/clube/ciclos/[month]', params: { month: cycle[1] } };
  const notes = pathname.match(/^\/jogos\/([^/]+)\/anotacoes$/);
  if (notes) {
    const id = safeDecode(notes[1]);
    return id ? { pathname: '/(app)/anotacoes/[id]', params: { id } } : null;
  }
  const list = pathname.match(/^\/listas\/([^/]+)$/);
  if (list) {
    const id = safeDecode(list[1]);
    return id ? { pathname: '/(app)/listas/[id]', params: { id } } : null;
  }
  const match = pathname.match(/^\/(jogos|perfil)\/([^/]+)$/);
  if (!match) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  if (!id || /[\u0000-\u001f\u007f]/.test(id)) return null;
  return match[1] === 'jogos'
    ? { pathname: '/(app)/jogos/[id]', params: { id } }
    : { pathname: '/(app)/perfil/[id]', params: { id } };
}

// Same rule as clubs.slug (CHECK slug ~ '^[a-z0-9][a-z0-9-]{2,63}$').
const CLUB_LINK = /^\/c\/([a-z0-9][a-z0-9-]{2,63})(\/.*)?$/;

/**
 * Club notifications link to `/c/<slug>/<screen>`; account ones (rewards) to `/<screen>`.
 * Returns the club slug (or null) and the app path inside it, or null for a malformed club link.
 */
export function splitClubLink(rawUrl: string): { clubSlug: string | null; path: string } | null {
  if (!rawUrl.startsWith('/c/')) return { clubSlug: null, path: rawUrl };
  const match = rawUrl.match(CLUB_LINK);
  if (!match) return null;
  return { clubSlug: match[1], path: match[2] || '/' };
}

/** The club a notification belongs to, when its link is club-scoped and valid. */
export function pushDestinationClubSlug(rawUrl: unknown): string | null {
  if (parsePushDestination(rawUrl) === null) return null;
  return splitClubLink(rawUrl as string)?.clubSlug ?? null;
}

export function parsePushDestination(rawUrl: unknown): PushNavIntent | null {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) return null;
  if (rawUrl.includes('#') || rawUrl.includes('\\') || /[\u0000-\u001f\u007f]/.test(rawUrl)) return null;
  const link = splitClubLink(rawUrl);
  if (!link) return null;
  return parseAppPath(link.path);
}

function parseAppPath(rawUrl: string): PushNavIntent | null {
  const queryAt = rawUrl.indexOf('?');
  const pathname = queryAt === -1 ? rawUrl : rawUrl.slice(0, queryAt);
  const search = queryAt === -1 ? '' : rawUrl.slice(queryAt);
  if (pathname === '/jogo-do-mes') {
    if (!search) return { pathname: DEFAULT_APP_ROUTE };
    if (search === '?section=timeline') return { pathname: '/(app)/clube/conversa' };
    return SECTION_QUERY.test(search) ? { pathname: DEFAULT_APP_ROUTE } : null;
  }
  if (search) return null;
  if (pathname === '/' || pathname === '/clube') return { pathname: DEFAULT_APP_ROUTE };
  if (pathname === '/ranking') return { pathname: '/(app)/clube/votacao' };
  if (pathname === '/conversa') return { pathname: '/(app)/clube/conversa' };
  if (pathname === '/perfil') return { pathname: '/(app)/(tabs)/perfil' };
  if (pathname === '/diario') return { pathname: '/(app)/(tabs)/diario' };
  if (pathname === '/atividade') return { pathname: '/(app)/(tabs)/atividade' };
  if (pathname === '/seus-jogos') return { pathname: '/(app)/(tabs)/diario' };
  if (pathname === '/jogos') return { pathname: '/(app)/(tabs)/jogos' };
  if (pathname === '/configuracoes') return { pathname: '/(app)/configuracoes' };
  if (pathname === '/goty-2026') return { pathname: DEFAULT_APP_ROUTE };
  return dynamicIntent(pathname);
}

export async function resolvePushDestination(rawUrl: unknown, exists: PushDestinationExists): Promise<PushNavIntent> {
  const intent = parsePushDestination(rawUrl);
  if (!intent) return { pathname: DEFAULT_APP_ROUTE };
  if (intent.pathname === '/(app)/jogos/[id]') {
    return await exists.game(intent.params.id) ? intent : { pathname: DEFAULT_APP_ROUTE };
  }
  if (intent.pathname === '/(app)/perfil/[id]') {
    return await exists.profile(intent.params.id) ? intent : { pathname: DEFAULT_APP_ROUTE };
  }
  return intent;
}

export function notificationResponseKey(value: NativeNotificationResponse) {
  return `${value.identifier}\u0000${value.actionIdentifier}`;
}

export class PushResponseInbox {
  private readonly handled = new Set<string>();
  private pending: NativeNotificationResponse | null = null;

  capture(response: NativeNotificationResponse) {
    const key = notificationResponseKey(response);
    if (this.handled.has(key)) return false;
    this.handled.add(key);
    if (response.actionIdentifier !== DEFAULT_ACTION || parsePushDestination(response.data.url) === null) return false;
    this.pending = response;
    return true;
  }

  peek() {
    return this.pending;
  }

  consume() {
    const value = this.pending;
    this.pending = null;
    return value;
  }

  clearPending() {
    this.pending = null;
  }
}

export type PushAuthBoundary = {
  ready: boolean;
  userId: string | null;
  epoch: number;
  isDemo: boolean;
};

type PushNavigationResolution = {
  generation: number;
  response: NativeNotificationResponse;
};

const DEMO_IDENTITY = Symbol('demo');

function sameBoundary(left: PushAuthBoundary | null, right: PushAuthBoundary) {
  return left?.ready === right.ready && left.userId === right.userId
    && left.epoch === right.epoch && left.isDemo === right.isDemo;
}

export class PushNavigationCoordinator {
  private readonly inbox = new PushResponseInbox();
  private boundary: PushAuthBoundary | null = null;
  private settledIdentity: string | null | typeof DEMO_IDENTITY | undefined;
  private generation = 0;

  capture(response: NativeNotificationResponse) {
    if (!this.inbox.capture(response)) return false;
    this.generation += 1;
    return true;
  }

  updateBoundary(next: PushAuthBoundary) {
    if (!sameBoundary(this.boundary, next)) {
      this.boundary = next;
      this.generation += 1;
    }
    if (next.isDemo) {
      this.inbox.clearPending();
      this.settledIdentity = DEMO_IDENTITY;
      return false;
    }
    if (!next.ready) {
      if (this.settledIdentity === DEMO_IDENTITY) {
        this.inbox.clearPending();
        this.settledIdentity = next.userId;
      } else if (typeof next.userId === 'string'
        && typeof this.settledIdentity === 'string'
        && next.userId !== this.settledIdentity) {
        this.inbox.clearPending();
        this.settledIdentity = next.userId;
      } else if (next.userId === null && typeof this.settledIdentity === 'string') {
        this.inbox.clearPending();
        this.settledIdentity = null;
      }
      return false;
    }
    if (!next.userId) {
      if (typeof this.settledIdentity === 'string' || this.settledIdentity === DEMO_IDENTITY) {
        this.inbox.clearPending();
      }
      this.settledIdentity = null;
      return false;
    }
    if ((typeof this.settledIdentity === 'string' && this.settledIdentity !== next.userId)
      || this.settledIdentity === DEMO_IDENTITY) {
      this.inbox.clearPending();
    }
    this.settledIdentity = next.userId;
    return true;
  }

  beginResolution(): PushNavigationResolution | null {
    const response = this.inbox.peek();
    if (!response) return null;
    this.generation += 1;
    return { generation: this.generation, response };
  }

  isCurrent(resolution: PushNavigationResolution, currentBoundary?: PushAuthBoundary) {
    if (currentBoundary && (!sameBoundary(this.boundary, currentBoundary)
      || !currentBoundary.ready || !currentBoundary.userId || currentBoundary.isDemo)) return false;
    return this.generation === resolution.generation && this.inbox.peek() === resolution.response;
  }

  consume(resolution: PushNavigationResolution, currentBoundary?: PushAuthBoundary) {
    if (!this.isCurrent(resolution, currentBoundary)) return null;
    return this.inbox.consume();
  }

  peek() {
    return this.inbox.peek();
  }
}
