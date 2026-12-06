export interface AuthSessionSnapshot {
  ready: boolean;
  userId: string | null;
  isDemo: boolean;
  mfaUserId?: string | null;
}

export interface InitialSessionGate {
  observeAuthEvent(): void;
  shouldApplyInitialRead(): boolean;
}

export function createInitialSessionGate(): InitialSessionGate {
  let observedAuthEvent = false;
  return {
    observeAuthEvent() {
      observedAuthEvent = true;
    },
    shouldApplyInitialRead() {
      return !observedAuthEvent;
    },
  };
}

export function shouldHydrateAuthSession(
  nextUserId: string | null,
  current: AuthSessionSnapshot,
  nextMfaPending = false,
): boolean {
  const currentMfaPending = Boolean(current.mfaUserId);
  const currentUserId = current.mfaUserId || current.userId;
  return !current.ready || current.isDemo || currentUserId !== nextUserId || currentMfaPending !== nextMfaPending;
}
