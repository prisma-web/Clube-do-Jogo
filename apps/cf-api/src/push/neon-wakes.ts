import { MEETING_REMINDER_RULES, meetingReminderSchedule, type ClubMeeting } from "@clube-do-jogo/domain/meetings";
import { REALTIME_UUID } from "../realtime/protocol";
import type { PostgrestRow } from "../realtime/postgrest";

const WAKE_DELAY_MS = 2 * 60_000;
const RETRY_BASE_MS = 6 * 60_000;
const RETRY_CAP_MS = 2 * 60 * 60_000;
const MAX_WAKE_ATTEMPTS = 16;

const REMINDER_ANSWERS = [...new Set(MEETING_REMINDER_RULES.map((rule) => rule.answer))];

export async function armWake(db: D1Database, kind: "write" | "sync", now: number): Promise<string | null> {
  const id = `${kind}:${crypto.randomUUID()}`;
  try {
    await db.prepare("INSERT INTO neon_wakes (id, due_at) VALUES (?1, ?2)").bind(id, now + WAKE_DELAY_MS).run();
    return id;
  } catch (error) {
    console.error(`arming a ${kind} wake failed`, error);
    return null;
  }
}

function reminderWakes(row: PostgrestRow, since: number): Array<{ id: string; dueAt: number }> {
  if (typeof row.id !== "string" || !REALTIME_UUID.test(row.id) || typeof row.starts_at !== "string") return [];
  const meeting = { status: row.status as ClubMeeting["status"], starts_at: row.starts_at };
  return REMINDER_ANSWERS.flatMap((answer) => meetingReminderSchedule(meeting, answer, new Date(since))).map((reminder) => {
    const dueAt = reminder.dueAt.getTime();
    return { id: `meeting:${row.id}:${dueAt}`, dueAt };
  });
}

export async function armReminderWakes(db: D1Database, meetings: readonly PostgrestRow[], since: number): Promise<void> {
  const wakes = meetings.flatMap((meeting) => reminderWakes(meeting, since));
  if (!wakes.length) return;
  await db
    .prepare("INSERT OR IGNORE INTO neon_wakes (id, due_at) SELECT value ->> 'id', value ->> 'dueAt' FROM json_each(?1)")
    .bind(JSON.stringify(wakes))
    .run();
}

export async function takeDueWakes(db: D1Database, now: number): Promise<string[]> {
  const [, taken] = await db.batch<{ id: string }>([
    db.prepare("DELETE FROM neon_wakes WHERE due_at <= ?1 AND attempts >= ?2").bind(now, MAX_WAKE_ATTEMPTS),
    db
      .prepare("UPDATE neon_wakes SET attempts = attempts + 1, due_at = ?1 + min(?2 << attempts, ?3) WHERE due_at <= ?1 RETURNING id")
      .bind(now, RETRY_BASE_MS, RETRY_CAP_MS),
  ]);
  return taken.results.map((wake) => wake.id);
}

export async function clearWakes(db: D1Database, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await db.prepare("DELETE FROM neon_wakes WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(ids)).run();
}
