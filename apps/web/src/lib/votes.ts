import { VOTE_CONFLICT_KEY, voteRow, type DataSupabaseClient, type VoteRowInput } from "@clube-do-jogo/data";

export function upsertVote(supabase: DataSupabaseClient, input: VoteRowInput) {
  return supabase.from("votes").upsert(voteRow(input), { onConflict: VOTE_CONFLICT_KEY });
}
