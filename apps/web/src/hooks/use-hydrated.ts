import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * False in the server HTML and during hydration, true once React handles events. Forms that carry
 * credentials keep their submit button disabled until then, so the browser never submits natively.
 */
export function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
