import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoredProgress } from "@clube-do-jogo/domain";
import { UserFacingError } from "./user-errors";

export { transitionProgress } from "@clube-do-jogo/domain";
export type { StoredProgress } from "@clube-do-jogo/domain";

export const PROGRESS_CHANGED_MESSAGE =
  "Seu progresso neste jogo mudou em outro lugar. Confira os dados atualizados e tente novamente.";

/** Thrown when the stored progress no longer matches what the screen showed. */
export class ProgressChangedError extends UserFacingError {
  constructor() {
    super(PROGRESS_CHANGED_MESSAGE);
    this.name = "ProgressChangedError";
  }
}

/**
 * Writes a status transition only if the row is still the one the member saw.
 *
 * `transitionProgress` keeps the rating and start date from `previous`; a blind upsert built
 * from stale or missing data would erase them. So an existing row is updated only while its
 * status, rating and dates still match `previous` (compare-and-set), and a missing row is
 * inserted (never upserted). Any mismatch throws `ProgressChangedError`, so the caller rolls
 * back and reloads instead of overwriting.
 */
export async function saveProgressTransition(
  supabase: SupabaseClient,
  {
    userId,
    gameId,
    previous,
    next,
    now,
  }: {
    userId: string;
    gameId: string;
    /** The stored row as shown, or null when the member has no row for this game. */
    previous: StoredProgress | null;
    next: StoredProgress;
    now: string;
  },
) {
  const values = {
    status: next.status,
    rating: next.rating,
    rating_mode: next.rating_mode || "simple",
    rating_details: next.rating_details ?? null,
    started_at: next.started_at,
    finished_at: next.finished_at,
    updated_at: now,
  };
  if (!previous) {
    const { error } = await supabase
      .from("game_progress")
      .insert({ user_id: userId, game_id: gameId, ...values });
    if (error?.code === "23505") throw new ProgressChangedError();
    if (error) throw error;
    return;
  }
  let query = supabase
    .from("game_progress")
    .update(values)
    .eq("user_id", userId)
    .eq("game_id", gameId)
    .eq("status", previous.status);
  query =
    previous.rating === null
      ? query.is("rating", null)
      : // rating is numeric(5,2); the screen may hold an unrounded detailed average.
        query.eq("rating", Number(previous.rating).toFixed(2));
  query = previous.started_at
    ? query.eq("started_at", previous.started_at)
    : query.is("started_at", null);
  query = previous.finished_at
    ? query.eq("finished_at", previous.finished_at)
    : query.is("finished_at", null);
  const { data, error } = await query.select("user_id");
  if (error) throw error;
  if (!data?.length) throw new ProgressChangedError();
}
