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
  /** The placeholder art an admin picked (`club_settings.art`); see `clubArt` in lib/club-art.ts. */
  art?: number | null;
  /** When the club's photo last changed (`club_settings.picture_updated_at`); null = no photo. */
  pictureVersion?: string | null;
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
