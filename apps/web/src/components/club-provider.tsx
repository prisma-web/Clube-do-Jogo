"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";
import { ClubContext, type Club } from "./club-context";
export { useClub, type Club } from "./club-context";

type ClubSettingsRow = { timezone?: string; art?: number | null; picture_updated_at?: string | null };
type MembershipRow = {
  role: Club["role"];
  clubs: {
    id: string;
    name: string;
    slug: string;
    club_settings?: ClubSettingsRow | ClubSettingsRow[] | null;
  } | null;
};

function toClubs(rows: MembershipRow[]): Club[] {
  return rows
    .filter((row) => row.clubs)
    .map((row) => {
      const settings = row.clubs!.club_settings;
      const own = Array.isArray(settings) ? settings[0] : settings;
      return {
        id: row.clubs!.id,
        name: row.clubs!.name,
        slug: row.clubs!.slug,
        role: row.role,
        timezone: own?.timezone,
        art: own?.art ?? null,
        pictureVersion: own?.picture_updated_at ?? null,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
}

/**
 * The club list of the last signed-in account, kept in sessionStorage (this tab only) so a reload
 * renders the shell and the club layout at once; the list is then refreshed in the background.
 * The entry carries the account id and is ignored for any other account.
 */
type ClubsSnapshot = { accountId: string; clubs: Club[] };
const CLUBS_CACHE_KEY = "clube-do-jogo:clubs";
let cachedSnapshot: ClubsSnapshot | null | undefined;

function readClubsCache(): ClubsSnapshot | null {
  if (cachedSnapshot !== undefined) return cachedSnapshot;
  try {
    const value = JSON.parse(sessionStorage.getItem(CLUBS_CACHE_KEY) || "null") as ClubsSnapshot | null;
    cachedSnapshot =
      value && typeof value.accountId === "string" && Array.isArray(value.clubs) ? value : null;
  } catch {
    cachedSnapshot = null;
  }
  return cachedSnapshot;
}

function writeClubsCache(snapshot: ClubsSnapshot | null) {
  cachedSnapshot = snapshot;
  try {
    if (snapshot) sessionStorage.setItem(CLUBS_CACHE_KEY, JSON.stringify(snapshot));
    else sessionStorage.removeItem(CLUBS_CACHE_KEY);
  } catch {
    // Blocked storage: the list is simply fetched again on the next reload.
  }
}

const noSubscription = () => () => {};
const DEMO_CLUBS: Club[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Clube do Jogo",
    slug: "clube-do-jogo",
    role: "owner",
  },
];
const NO_CLUBS: Club[] = [];

export function ClubProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = pathname.match(/^\/c\/([^/]+)/)?.[1];
  const demo = !process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Read after hydration (the server snapshot is null), before the first paint.
  const cached = useSyncExternalStore(noSubscription, readClubsCache, () => null);
  const [session, setSession] = useState<{ accountId: string | null } | null>(
    demo ? { accountId: "demo-user" } : null,
  );
  const [fetched, setFetched] = useState<ClubsSnapshot | null>(null);
  const [failure, setFailure] = useState<{ accountId: string } | null>(null);
  const [revision, setRevision] = useState(0);
  // Until the session is read, the cached account stands in, so cached queries and the club
  // layout render at once. The auth event then confirms it or replaces it.
  const accountId = session ? session.accountId : (cached?.accountId ?? null);

  // The signed-in user comes from the local session (no network call); RLS enforces access.
  useEffect(() => {
    if (demo) return;
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      const nextId = event === "SIGNED_OUT" ? null : next?.user.id || null;
      // TOKEN_REFRESHED and the SIGNED_IN emitted on every tab focus keep the same user:
      // nothing to reload. Only a different account (or sign-out) changes the club list.
      setSession((current) =>
        current && current.accountId === nextId ? current : { accountId: nextId },
      );
      if (!nextId) {
        writeClubsCache(null);
        setFetched(null);
        setFailure(null);
      }
    });
    return () => subscription.unsubscribe();
  }, [demo]);

  const sessionAccountId = session?.accountId ?? null;
  useEffect(() => {
    if (demo || !sessionAccountId) return;
    let active = true;
    const supabase = createClient();
    const load = async () => {
      try {
        // Memberships, clubs and each club's timezone, art and picture version in one request.
        const { data, error } = await supabase
          .from("club_memberships")
          .select("role,clubs(id,name,slug,club_settings(timezone,art,picture_updated_at))")
          .eq("user_id", sessionAccountId)
          .eq("status", "active");
        if (error) throw error;
        if (!active) return;
        const next = toClubs((data || []) as unknown as MembershipRow[]);
        setFailure(null);
        // Keep the same array (and club objects) when nothing changed, so consumers that
        // depend on `club` do not reload or reset their forms.
        setFetched((current) => {
          const previous =
            current?.accountId === sessionAccountId
              ? current
              : cachedSnapshot?.accountId === sessionAccountId
                ? cachedSnapshot
                : null;
          if (previous && JSON.stringify(previous.clubs) === JSON.stringify(next))
            return previous;
          const snapshot = { accountId: sessionAccountId, clubs: next };
          writeClubsCache(snapshot);
          return snapshot;
        });
      } catch {
        if (active) setFailure({ accountId: sessionAccountId });
      }
    };
    void load();
    // Only this user's own memberships matter for the club list (join, leave, role change,
    // removal). Other members joining the club must not reload it.
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase.channel(`my-club-memberships:${sessionAccountId}`).on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "club_memberships",
          filter: `user_id=eq.${sessionAccountId}`,
        },
        () => void load(),
      ),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [demo, sessionAccountId, revision]);

  const known =
    fetched?.accountId === accountId ? fetched : cached?.accountId === accountId ? cached : null;
  const clubs = demo ? DEMO_CLUBS : accountId && known ? known.clubs : NO_CLUBS;
  const failed = Boolean(accountId && failure?.accountId === accountId);
  // A failed refresh keeps the cached list on screen; the error shows only with nothing to show.
  const error =
    failed && !known ? "Não foi possível carregar seus clubes. Tente novamente." : null;
  const loading = !demo && !known && !failed && (session ? Boolean(session.accountId) : true);
  const club = (slug ? clubs.find((c) => c.slug === slug) : null) || null;
  const value = useMemo(
    () => ({
      clubId: club?.id || null,
      club,
      clubs,
      loading,
      error,
      accountId,
      refresh: () => {
        setFailure(null);
        setRevision((r) => r + 1);
      },
    }),
    [accountId, club, clubs, error, loading],
  );
  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
}
