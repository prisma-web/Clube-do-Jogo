"use client";
import { EmptyState } from "@/components/ui/empty-state";

/** Feed of what the people you follow logged, rated, reviewed or listed. Owned by the diary agent. */
export function FriendActivity() {
  return <EmptyState title="Atividade de amigos" message="Em breve." compact />;
}
