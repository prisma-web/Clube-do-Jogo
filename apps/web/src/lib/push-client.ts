import { apiFetch } from "@/lib/api-client";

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
  }
}
