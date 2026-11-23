import { apiFetch } from "@/lib/api-client";

/** The Web Push subscription this browser holds for the app, if any. */
export async function browserPushSubscription() {
  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    typeof window === "undefined" ||
    !("PushManager" in window)
  )
    return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * Whether the signed-in account owns this browser's subscription. `null` when the server could not
 * answer, so callers never drop a subscription because of a network error.
 */
export async function ownsPushSubscription(endpoint: string) {
  try {
    const response = await apiFetch("/api/push/subscribe/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { owned?: unknown };
    return body.owned === true;
  } catch {
    return null;
  }
}

/**
 * Stops this browser from receiving the current account's notifications. Call it before signing out,
 * while the session can still delete the server row. Unsubscribing also invalidates the endpoint at
 * the push service, so a row that could not be deleted is pruned on the next send (404/410).
 * Never throws: signing out must not depend on it.
 */
export async function releaseBrowserPush() {
  try {
    const subscription = await browserPushSubscription();
    if (!subscription) return;
    await apiFetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => undefined);
    await subscription.unsubscribe().catch(() => false);
  } catch {
    // Push is best effort; the sign-out continues.
  }
}
