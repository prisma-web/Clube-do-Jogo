import type { DataSupabaseClient } from "@clube-do-jogo/data";
import webpush from "web-push";
import { uuidPattern } from "@clube/catalog-contracts";
import { enqueueNativePushNotification } from "./push-native";

type StoredPushSubscription = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushMessage = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

export type PushClub = {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member";
};

// Same allowlist as /api/push/subscribe and the operations worker: never send
// with the service role to an endpoint outside the browsers' push services.
const ALLOWED_PUSH_HOSTS = [
  "android.googleapis.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  ".notify.windows.com",
  ".push.apple.com",
];

function isAllowedEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return false;
    return ALLOWED_PUSH_HOSTS.some((host) =>
      host.startsWith(".")
        ? url.hostname.endsWith(host)
        : url.hostname === host,
    );
  } catch {
    return false;
  }
}

function notificationErrorStatus(error: unknown) {
  return typeof error === "object" &&
    error &&
    "statusCode" in error &&
    typeof error.statusCode === "number"
    ? error.statusCode
    : null;
}

export function isPushConfigured() {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT,
  );
}

export function isNativePushConfigured() {
  return Boolean(process.env.EXPO_PROJECT_ID);
}

/**
 * Resolves the club a push request belongs to and proves the caller is an
 * active member, using the caller's own (RLS) client. Archived clubs are hidden
 * by the clubs RLS policy, so they never resolve.
 *
 * `clubId` is optional only for single-club callers (the Expo app predates
 * multi-club): without it, the caller's sole active club is used, and a caller
 * in several clubs must name one.
 */
export async function resolvePushClub(
  db: DataSupabaseClient,
  userId: string,
  clubId: unknown,
): Promise<PushClub | null> {
  let query = db
    .from("club_memberships")
    .select("role,clubs!inner(id,name,slug)")
    .eq("user_id", userId)
    .eq("status", "active");
  if (clubId !== undefined && clubId !== null) {
    if (typeof clubId !== "string" || !uuidPattern.test(clubId)) return null;
    query = query.eq("club_id", clubId);
  }
  const { data, error } = await query.limit(2);
  if (error || data?.length !== 1) return null;
  const row = data[0] as unknown as {
    role: PushClub["role"];
    clubs: { id: string; name: string; slug: string } | null;
  };
  return row.clubs ? { ...row.clubs, role: row.role } : null;
}

export function isClubManager(club: PushClub) {
  return club.role === "owner" || club.role === "admin";
}

/** Club-scoped path for links inside notifications (`/ranking` → `/c/<slug>/ranking`). */
export function clubPath(club: Pick<PushClub, "slug">, path: string) {
  return `/c/${club.slug}${path}`;
}

/**
 * Active members of the club who may receive this notification: optionally
 * narrowed to `userIds`, never the actor, never members who turned push off,
 * and never members who blocked the actor.
 */
export async function clubPushRecipients(
  admin: DataSupabaseClient,
  clubId: string,
  userIds?: string[],
  excludeUserId?: string,
) {
  if (userIds && !userIds.length) return [];
  let query = admin
    .from("club_memberships")
    .select("user_id")
    .eq("club_id", clubId)
    .eq("status", "active");
  if (userIds) query = query.in("user_id", userIds);
  if (excludeUserId) query = query.neq("user_id", excludeUserId);
  const { data: members, error } = await query;
  if (error) throw error;
  const ids = (members || []).map((member) => member.user_id as string);
  if (!ids.length) return ids;
  const [preferences, blocks] = await Promise.all([
    admin
      .from("account_preferences")
      .select("user_id")
      .eq("push_enabled", false)
      .in("user_id", ids),
    excludeUserId
      ? admin
          .from("user_blocks")
          .select("user_id")
          .eq("blocked_user_id", excludeUserId)
          .in("user_id", ids)
      : Promise.resolve({ data: [] as { user_id: string }[], error: null }),
  ]);
  if (preferences.error) throw preferences.error;
  if (blocks.error) throw blocks.error;
  const muted = new Set(
    [...(preferences.data || []), ...(blocks.data || [])].map(
      (row) => row.user_id as string,
    ),
  );
  return ids.filter((id) => !muted.has(id));
}

/** Web push to the given users' browser subscriptions. */
export async function sendPushNotification(
  admin: DataSupabaseClient,
  message: PushMessage,
  userIds: string[],
) {
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT;
  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject)
    return { sent: 0, configured: false };
  if (!userIds.length) return { sent: 0, configured: true };

  const { data: subscriptions, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .in("user_id", userIds);
  if (error) throw error;
  const storedSubscriptions = (
    (subscriptions || []) as StoredPushSubscription[]
  ).filter((subscription) => isAllowedEndpoint(subscription.endpoint));
  if (!storedSubscriptions.length) return { sent: 0, configured: true };

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const payload = JSON.stringify(message);
  const results = await Promise.allSettled(
    storedSubscriptions.map((subscription) =>
      webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        { TTL: 60 * 60 * 24, timeout: 10_000 },
      ),
    ),
  );
  const expiredIds = results.flatMap((result, index) => {
    const status =
      result.status === "rejected"
        ? notificationErrorStatus(result.reason)
        : null;
    return status === 404 || status === 410
      ? [storedSubscriptions[index].id]
      : [];
  });
  if (expiredIds.length)
    await admin.from("push_subscriptions").delete().in("id", expiredIds);

  return {
    sent: results.filter((result) => result.status === "fulfilled").length,
    configured: true,
  };
}

/**
 * Event keys are global (unique in the delivery tables), so every club event
 * key carries its club.
 */
export function clubEventKey(clubId: string, key: string) {
  return `club:${clubId}:${key}`;
}

/**
 * Sends one club notification on both channels: web push now, and native
 * (Expo) push through the durable native delivery queue. Recipients are always
 * resolved from the club's active membership.
 */
export async function dispatchClubPushNotification(
  admin: DataSupabaseClient,
  {
    clubId,
    eventKey,
    message,
    userIds,
    excludeUserId,
    sendWeb = true,
  }: {
    clubId: string;
    eventKey: string;
    message: PushMessage;
    userIds?: string[];
    excludeUserId?: string;
    sendWeb?: boolean;
  },
) {
  const recipients = await clubPushRecipients(
    admin,
    clubId,
    userIds,
    excludeUserId,
  );
  const scopedKey = clubEventKey(clubId, eventKey);
  const [web, native] = await Promise.allSettled([
    sendWeb
      ? sendPushNotification(admin, message, recipients)
      : Promise.resolve({ sent: 0, configured: isPushConfigured() }),
    enqueueNativePushNotification(admin, scopedKey, message, recipients),
  ]);
  if (web.status === "rejected") throw web.reason;
  return {
    ...web.value,
    native:
      native.status === "fulfilled"
        ? native.value
        : {
            queued: 0,
            configured: isNativePushConfigured(),
            error: "native_enqueue_failed",
          },
  };
}

export function formatPushMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}
