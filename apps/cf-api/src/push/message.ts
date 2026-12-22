export type PushMessage = { title: string; body: string; url: string; tag: string };

export type DeliveryOutcome = { kind: "sent"; ticketId?: string } | { kind: "retry" | "failed" | "gone"; error: string };

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

const MAX_PAYLOAD_BYTES = 3000;

function boundedText(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length <= max ? value : null;
}

export function parsePushMessage(value: unknown): PushMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const title = boundedText(record.title, 200);
  const body = boundedText(record.body ?? "", 1000);
  const url = boundedText(record.url, 500);
  if (!title || body === null || !url || !url.startsWith("/") || url.startsWith("//")) return null;
  const tag = record.tag === undefined || record.tag === "" ? url : boundedText(record.tag, 200);
  if (!tag) return null;
  const message = { title, body, url, tag };
  return new TextEncoder().encode(JSON.stringify(message)).length <= MAX_PAYLOAD_BYTES ? message : null;
}
