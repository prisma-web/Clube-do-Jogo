"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useAddToVote as useSharedAddToVote, voteLedger, type AddToVoteDeps } from "@clube-do-jogo/client";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-context";
import { clubSlugFromPath } from "@/components/club-provider";
import { apiFetch } from "@/lib/api-client";

export type VoteGame = { id: string; title: string };

export type AddToVoteRequest = { game: VoteGame; open: boolean; clubId: string | null; seq: number };
let request: AddToVoteRequest | null = null;
const listeners = new Set<() => void>();
const setRequest = (next: AddToVoteRequest) => {
  request = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => void listeners.delete(callback);
};
const getRequest = () => request;
const openAddToVote = (game: VoteGame, clubId: string | null) => setRequest({ game, open: true, clubId, seq: (request?.seq ?? 0) + 1 });

export const closeAddToVote = (closing: AddToVoteRequest) => setRequest({ ...closing, open: false });

export const cancelAddToVote = () => {
  if (request?.open) closeAddToVote(request);
};

export const useAddToVoteRequest = () => useSyncExternalStore(subscribe, getRequest, getRequest);

export const addToVoteDeps: AddToVoteDeps = { ledger: voteLedger, request: apiFetch };

export function useAddToVote() {
  const { showError } = useAppPick("showError");
  const { clubs } = useClub();
  const slug = clubSlugFromPath(usePathname());
  const clubId = clubs.find((club) => club.slug === slug)?.id ?? null;
  return useSharedAddToVote(addToVoteDeps, { clubs, currentClubId: clubId, openPicker: openAddToVote, showError });
}
