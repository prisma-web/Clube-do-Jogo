import { apiRoutes, createCfRequest, type ApiRequestBody } from "@clube-do-jogo/data";
import { apiFetch } from "@/lib/api-client";
import { webCf } from "@/lib/cf-ports";

const SAVED_KEY = "clube-push-saved";
const REQUEST_TIMEOUT_MS = 4000;
const WORKER_SUBSCRIBE = "/v1/push/subscribe";

type Saved = { userId: string; endpoint: string; renewing?: true };

function pushRequest(method: "POST" | "DELETE", body: ApiRequestBody<"pushSubscribe">, signal?: AbortSignal) {
  const cf = webCf();
  const init = { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...(signal ? { signal } : {}) };
  return cf ? createCfRequest({ apiUrl: cf.backend.apiUrl, auth: cf.auth })(WORKER_SUBSCRIBE, init) : apiFetch(apiRoutes.pushSubscribe.path, init);
}

function statusRequest(endpoint: string) {
  const cf = webCf();
  if (cf) return createCfRequest({ apiUrl: cf.backend.apiUrl, auth: cf.auth })(`${WORKER_SUBSCRIBE}/status?endpoint=${encodeURIComponent(endpoint)}`);
  return apiFetch("/api/push/subscribe/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
}

function readSaved(): Saved | null {
  if (!webCf()) return null;
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null") as Saved | null;
  } catch {
    return null;
  }
}

function writeSaved(saved: Saved | null) {
  if (!webCf()) return;
  try {
    if (saved) localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    else localStorage.removeItem(SAVED_KEY);
  } catch {
  }
}

function base64UrlToUint8Array(value: string) {
  const base64 = `${value.replace(/-/g, "+").replace(/_/g, "/")}${"=".repeat((4 - (value.length % 4)) % 4)}`;
  return Uint8Array.from(window.atob(base64), (character) => character.charCodeAt(0));
}

function madeWithAnotherKey(subscription: PushSubscription, publicKey: string) {
  const used = subscription.options.applicationServerKey;
  if (!used) return false;
  const expected = base64UrlToUint8Array(publicKey);
  const actual = new Uint8Array(used);
  return actual.length !== expected.length || actual.some((byte, index) => byte !== expected[index]);
}

async function saveSubscription(
  userId: string | null,
  registration: ServiceWorkerRegistration,
  existing: PushSubscription | null,
  publicKey: string,
) {
  const saved = readSaved();
  let retired = saved?.renewing && saved.userId === userId ? saved.endpoint : null;
  let current = existing;
  if (existing && webCf() && madeWithAnotherKey(existing, publicKey)) {
    retired = existing.endpoint;
    current = null;
    if (userId) writeSaved({ userId, endpoint: retired, renewing: true });
    await existing.unsubscribe();
  }
  const subscription =
    current ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToUint8Array(publicKey) }));
  const response = await pushRequest("POST", subscription.toJSON());
  if (!response.ok) throw new Error("Não foi possível salvar a inscrição.");
  if (userId) writeSaved({ userId, endpoint: subscription.endpoint });
  if (retired) await pushRequest("DELETE", { endpoint: retired }).catch(() => undefined);
}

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

export async function subscribeBrowserPush(userId: string | null, publicKey: string) {
  const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  await saveSubscription(userId, registration, await registration.pushManager.getSubscription(), publicKey);
}

async function bringToWorker(userId: string) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!publicKey || !webCf() || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const saved = readSaved();
  if (saved && saved.userId !== userId) return;
  const subscription = await browserPushSubscription();
  if (!subscription && !saved?.renewing) return;
  if (subscription) {
    if (!saved && !(await ownsPushSubscription(subscription.endpoint))) return;
    const known = saved?.endpoint ?? subscription.endpoint;
    if (known === subscription.endpoint && !madeWithAnotherKey(subscription, publicKey)) {
      writeSaved({ userId, endpoint: known });
      return;
    }
  }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  await saveSubscription(userId, registration, subscription, publicKey);
}

let syncing: Promise<void> | null = null;

export function syncBrowserPush(userId: string): Promise<void> {
  syncing ??= bringToWorker(userId)
    .catch(() => undefined)
    .finally(() => {
      syncing = null;
    });
  return syncing;
}

export async function ownsPushSubscription(endpoint: string) {
  try {
    const response = await statusRequest(endpoint);
    if (!response.ok) return null;
    const body = (await response.json()) as { owned?: unknown };
    return body.owned === true;
  } catch {
    return null;
  }
}

export async function releaseBrowserPush() {
  writeSaved(null);
  try {
    const subscription = await browserPushSubscription();
    if (!subscription) return;
    await pushRequest("DELETE", { endpoint: subscription.endpoint }, AbortSignal.timeout(REQUEST_TIMEOUT_MS)).catch(() => undefined);
    await subscription.unsubscribe().catch(() => false);
  } catch {
  }
}
