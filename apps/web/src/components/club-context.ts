"use client";
import { createContext, useContext } from "react";

// The club context lives apart from ClubProvider so light components (links on public
// pages) can read it without pulling the Supabase client into their bundle.
export interface Club {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member";
  timezone?: string;
}
const ClubContext = createContext<{
  clubId: string | null;
  club: Club | null;
  clubs: Club[];
  loading: boolean;
  error: string | null;
  accountId: string | null;
  refresh: () => void;
}>({
  clubId: null,
  club: null,
  clubs: [],
  loading: false,
  error: null,
  accountId: null,
  refresh: () => {},
});

export { ClubContext };

export function useClub() {
  return useContext(ClubContext);
}
