export interface AuthSessionSnapshot {
  ready: boolean;
  userId: string | null;
  isDemo: boolean;
  /** The account waiting on the two-step challenge (its userId stays null until aal2). */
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

/**
 * Whether an auth event changes what the app shows: another identity, or the same one crossing
 * the two-step boundary (password-only session of an account with a factor ⇄ verified session).
 */
export function shouldHydrateAuthSession(
  nextUserId: string | null,
  current: AuthSessionSnapshot,
  nextMfaPending = false,
): boolean {
  const currentMfaPending = Boolean(current.mfaUserId);
  const currentUserId = current.mfaUserId || current.userId;
  return !current.ready || current.isDemo || currentUserId !== nextUserId || currentMfaPending !== nextMfaPending;
}
