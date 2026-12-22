import type { Env } from "../env";
import { EXPO_MESSAGES_PER_REQUEST, fetchExpoReceipts, type ExpoReceipt } from "../push/expo-push";
import type { Fetcher } from "../push/message";

export const RECEIPT_DELAY_MS = 15 * 60_000;
export const RECEIPT_TTL_MS = 24 * 60 * 60_000;
export const RECEIPTS_PER_CHECK = 10 * EXPO_MESSAGES_PER_REQUEST;

export type ReceiptCheck = { checked: number; delivered: number; failed: number; gone: number; expired: number };

type Pending = { id: string; user_id: string; target_id: string; expo_ticket_id: string; expo_push_token: string; sent_at: number };

type Verdict = { id: string; ticket: string; status: "sent" | "failed" | "dead"; error: string | null; delivered: number | null; clear: boolean };

function verdict(row: Pending, receipt: ExpoReceipt | undefined, now: number): Verdict | null {
  const base = { id: row.id, ticket: row.expo_ticket_id };
  if (receipt?.kind === "delivered") return { ...base, status: "sent", error: null, delivered: now, clear: false };
  if (receipt) return { ...base, status: receipt.kind === "gone" ? "dead" : "failed", error: receipt.error, delivered: null, clear: false };
  if (row.sent_at <= now - RECEIPT_TTL_MS) return { ...base, status: "sent", error: "receipt_unavailable", delivered: null, clear: true };
  return null;
}

export async function checkExpoReceipts(env: Env, deps: { fetch: Fetcher; limit?: number }, clock: () => number): Promise<ReceiptCheck> {
  const db = env.OPS_DB;
  const now = clock();
  const { results: pending } = await db
    .prepare(
      `SELECT id, user_id, target_id, expo_ticket_id, expo_push_token, sent_at FROM push_outbox
       WHERE status = 'sent' AND expo_ticket_id IS NOT NULL AND delivered_at IS NULL AND sent_at <= ?1
       ORDER BY sent_at, id LIMIT ?2`,
    )
    .bind(now - RECEIPT_DELAY_MS, deps.limit ?? RECEIPTS_PER_CHECK)
    .all<Pending>();
  const tally: ReceiptCheck = { checked: pending.length, delivered: 0, failed: 0, gone: 0, expired: 0 };
  if (!pending.length) return tally;

  const receipts = await fetchExpoReceipts(
    deps.fetch,
    pending.map((row) => row.expo_ticket_id),
    env.EXPO_ACCESS_TOKEN,
  );
  const verdicts: Verdict[] = [];
  const gone: Pending[] = [];
  for (const row of pending) {
    const receipt = receipts.get(row.expo_ticket_id);
    const next = verdict(row, receipt, now);
    if (!next) continue;
    verdicts.push(next);
    if (next.clear) tally.expired += 1;
    else if (next.delivered !== null) tally.delivered += 1;
    else if (receipt?.kind === "gone") {
      tally.gone += 1;
      gone.push(row);
    } else tally.failed += 1;
  }
  if (!verdicts.length) return tally;

  await db.batch([
    db
      .prepare(
        `UPDATE native_push_installations AS n SET disabled_at = ?2, updated_at = ?2, version = version + 1
         FROM json_each(?1) v
         WHERE n.id = v.value ->> 'target_id' AND n.user_id = v.value ->> 'user_id'
           AND n.expo_push_token = v.value ->> 'expo_push_token' AND n.updated_at <= v.value ->> 'sent_at' AND +n.disabled_at IS NULL`,
      )
      .bind(JSON.stringify(gone.map(({ target_id, user_id, expo_push_token, sent_at }) => ({ target_id, user_id, expo_push_token, sent_at }))), now),
    db
      .prepare(
        `UPDATE push_outbox SET status = v.value ->> 'status', last_error = v.value ->> 'error',
           delivered_at = v.value ->> 'delivered',
           expo_ticket_id = CASE WHEN v.value ->> 'clear' THEN NULL ELSE expo_ticket_id END, updated_at = ?2
         FROM json_each(?1) v
         WHERE push_outbox.id = v.value ->> 'id' AND push_outbox.expo_ticket_id = v.value ->> 'ticket'
           AND +push_outbox.status = 'sent' AND push_outbox.delivered_at IS NULL`,
      )
      .bind(JSON.stringify(verdicts), now),
  ]);
  return tally;
}
