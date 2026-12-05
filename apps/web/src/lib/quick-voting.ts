import { VOTE_CONFLICT_KEY, voteRow, type DataSupabaseClient, type VoteRowInput } from "@clube-do-jogo/data";

const QUICK_VOTING_EVENT = "clube:quick-voting";

export function requestQuickVoting() {
  window.dispatchEvent(new CustomEvent(QUICK_VOTING_EVENT));
}

export function onQuickVotingRequest(listener: () => void) {
  window.addEventListener(QUICK_VOTING_EVENT, listener);
  return () => window.removeEventListener(QUICK_VOTING_EVENT, listener);
}

export function saveQuickVote(supabase: DataSupabaseClient, input: VoteRowInput) {
  return supabase.from("votes").upsert(voteRow(input), { onConflict: VOTE_CONFLICT_KEY });
}
