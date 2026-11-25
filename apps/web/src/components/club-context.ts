"use client";
import { createContext, useContext } from "react";

export interface Club {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member";
  timezone?: string;
  art?: number | null;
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
