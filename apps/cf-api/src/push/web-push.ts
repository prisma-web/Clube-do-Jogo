import type { DeliveryOutcome, Fetcher } from "./message";
import { encryptAes128gcm, isVapidSubject, vapidAuthorization, type VapidKeys } from "./vapid-webcrypto";

const PUSH_SERVICE_HOSTS = ["android.googleapis.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"];
const PUSH_SERVICE_SUFFIXES = [".notify.windows.com", ".push.apple.com"];
const MAX_ENDPOINT_LENGTH = 2048;
const TTL_SECONDS = 24 * 60 * 60;
const REQUEST_TIMEOUT_MS = 10_000;

export type WebPushTarget = { endpoint: string; p256dh: string; auth: string };

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname;
  return PUSH_SERVICE_HOSTS.includes(host) || PUSH_SERVICE_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

function classify(status: number): DeliveryOutcome {
  if (status >= 200 && status < 300) return { kind: "sent" };
  if (status === 404 || status === 410) return { kind: "gone", error: `http_${status}` };
  if (status === 429 || status >= 500) return { kind: "retry", error: `http_${status}` };
  return { kind: "failed", error: `http_${status}` };
}

export async function sendWebPush(
  fetcher: Fetcher,
  target: WebPushTarget,
  payload: string,
  vapid: VapidKeys,
  now: number,
): Promise<DeliveryOutcome> {
  if (!isAllowedPushEndpoint(target.endpoint)) return { kind: "gone", error: "endpoint_rejected" };
  let body: Uint8Array<ArrayBuffer>;
  try {
    body = await encryptAes128gcm(new TextEncoder().encode(payload), target);
  } catch {
    return { kind: "gone", error: "invalid_subscription_keys" };
  }
  try {
    const response = await fetcher(target.endpoint, {
      method: "POST",
      headers: {
        authorization: await vapidAuthorization(target.endpoint, vapid, now),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(TTL_SECONDS),
        urgency: "normal",
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return classify(response.status);
  } catch {
    return { kind: "retry", error: "network" };
  }
}

export function vapidKeys(env: { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string }): VapidKeys | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env;
  return publicKey && privateKey && subject && isVapidSubject(subject) ? { publicKey, privateKey, subject } : null;
}
