"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { LEGACY_CLUB_ID, uniqueTopic } from "@clube-do-jogo/data";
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
  }
}

const noSubscription = () => () => {};
const DEMO_CLUBS: Club[] = [
  {
    id: LEGACY_CLUB_ID,
    name: "Clube do Jogo",
    slug: "clube-do-jogo",
    role: "owner",
  },
];
const NO_CLUBS: Club[] = [];

export function clubSlugFromPath(pathname: string) {
  return pathname.match(/^\/c\/([^/]+)/)?.[1];
}

export function ClubProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = clubSlugFromPath(pathname);
  const demo = !process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cached = useSyncExternalStore(noSubscription, readClubsCache, () => null);
  const [session, setSession] = useState<{ accountId: string | null } | null>(
    demo ? { accountId: "demo-user" } : null,
  );
  const [fetched, setFetched] = useState<ClubsSnapshot | null>(null);
  const [failure, setFailure] = useState<{ accountId: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const accountId = session ? session.accountId : (cached?.accountId ?? null);

  useEffect(() => {
    if (demo) return;
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      const nextId = event === "SIGNED_OUT" ? null : next?.user.id || null;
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
        const { data, error } = await supabase
          .from("club_memberships")
          .select("role,clubs(id,name,slug,club_settings(timezone,art,picture_updated_at))")
          .eq("user_id", sessionAccountId)
          .eq("status", "active");
        if (error) throw error;
        if (!active) return;
        const next = toClubs((data || []) as unknown as MembershipRow[]);
        setFailure(null);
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
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase.channel(uniqueTopic(`my-club-memberships:${sessionAccountId}`)).on(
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
