import type { DeliveryOutcome, Fetcher, PushMessage } from "./message";

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
export const EXPO_MESSAGES_PER_REQUEST = 100;
const REQUEST_TIMEOUT_MS = 15_000;
export const EXPO_PUSH_TOKEN = /^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

export type ExpoDelivery = { token: string; message: PushMessage };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function ticketOutcome(ticket: unknown): DeliveryOutcome {
  const record = asRecord(ticket);
  if (record?.status === "ok") return typeof record.id === "string" ? { kind: "sent", ticketId: record.id } : { kind: "sent" };
  const details = asRecord(record?.details);
  const code = typeof details?.error === "string" ? details.error : "InvalidTicket";
  if (code === "DeviceNotRegistered") return { kind: "gone", error: code };
  if (code === "MessageRateExceeded") return { kind: "retry", error: code };
  return { kind: "failed", error: code };
}

function expoHeaders(accessToken?: string): Record<string, string> {
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  return headers;
}

export async function sendExpoPush(fetcher: Fetcher, deliveries: ExpoDelivery[], accessToken?: string): Promise<DeliveryOutcome[]> {
  if (!deliveries.length) return [];
  const every = (outcome: DeliveryOutcome) => deliveries.map(() => outcome);
  const headers = expoHeaders(accessToken);
  let response: Response;
  try {
    response = await fetcher(EXPO_PUSH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(
        deliveries.map(({ token, message }) => ({
          to: token,
          title: message.title,
          body: message.body,
          sound: "default",
          channelId: "default",
          priority: "high",
          data: { url: message.url, tag: message.tag },
        })),
      ),
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return every({ kind: "retry", error: "network" });
  }
  if (!response.ok) {
    const error = `http_${response.status}`;
    return every(response.status === 429 || response.status >= 500 ? { kind: "retry", error } : { kind: "failed", error });
  }
  const tickets = asRecord(await response.json().catch(() => null))?.data;
  if (!Array.isArray(tickets) || tickets.length !== deliveries.length) return every({ kind: "retry", error: "malformed_response" });
  return tickets.map(ticketOutcome);
}

export type ExpoReceipt = { kind: "delivered" } | { kind: "failed" | "gone"; error: string };

function receiptOf(value: unknown): ExpoReceipt {
  const record = asRecord(value);
  if (record?.status === "ok") return { kind: "delivered" };
  const details = asRecord(record?.details);
  const code = typeof details?.error === "string" ? details.error : "InvalidReceipt";
  return code === "DeviceNotRegistered" ? { kind: "gone", error: code } : { kind: "failed", error: code };
}

export async function fetchExpoReceipts(fetcher: Fetcher, ticketIds: string[], accessToken?: string): Promise<Map<string, ExpoReceipt>> {
  const response = await fetcher(EXPO_RECEIPTS_URL, {
    method: "POST",
    headers: expoHeaders(accessToken),
    body: JSON.stringify({ ids: ticketIds }),
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`getReceipts answered ${response.status}`);
  const data = asRecord(asRecord(await response.json().catch(() => null))?.data);
  if (!data) throw new Error("getReceipts answered without data");
  return new Map(ticketIds.filter((id) => id in data).map((id) => [id, receiptOf(data[id])]));
}
