import { appPath, HOME_PATH } from '../lib/nav-intent';
import type { NativeNotificationResponse } from './push-controller';

export type PushNavIntent = string;

const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';
const CLUB_LINK = /^\/c\/([a-z0-9][a-z0-9-]{2,63})(\/.*)?$/;

export type PushDestinationExists = {
  game(id: string): Promise<boolean>;
  profile(id: string): Promise<boolean>;
};

function safeDecode(value: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(value);
  } catch {
    return null;
  }
  return id && !/[\u0000-\u001f\u007f/]/.test(id) && id !== '..' && id !== '.' ? id : null;
}

export function parsePushDestination(rawUrl: unknown): PushNavIntent | null {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) return null;
  if (rawUrl.includes('#') || rawUrl.includes('\\') || /[\u0000-\u001f\u007f]/.test(rawUrl)) return null;
  if (rawUrl.startsWith('/c/') && !CLUB_LINK.test(rawUrl.split('?')[0])) return null;
  const path = appPath(rawUrl);
  if (!path) return null;
  const ids = path.split('?')[0].split('/').slice(2);
  return ids.every((id) => safeDecode(id) !== null) ? path : null;
}

export function pushDestinationClubSlug(rawUrl: unknown): string | null {
  if (parsePushDestination(rawUrl) === null) return null;
  return (rawUrl as string).match(CLUB_LINK)?.[1] ?? null;
}

export async function resolvePushDestination(rawUrl: unknown, exists: PushDestinationExists): Promise<PushNavIntent> {
  const path = parsePushDestination(rawUrl);
  if (!path) return HOME_PATH;
  const match = path.match(/^\/(jogos|perfil)\/([^/?]+)$/);
  if (!match) return path;
  const id = safeDecode(match[2])!;
  const found = match[1] === 'jogos' ? await exists.game(id) : await exists.profile(id);
  return found ? path : HOME_PATH;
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
