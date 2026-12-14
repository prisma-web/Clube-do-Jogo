"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { DEMO_CLUB, readActiveMembershipRows, sortClubsByName, type ActiveMembershipRow } from "@clube-do-jogo/data";
import { createClient, createDataPort } from "@/lib/supabase/client";
import { cfBackend } from "@/lib/cf-backend";
import { webCf } from "@/lib/cf-ports";
import { watchCfSession } from "@/lib/cf-session";
import { ClubContext, type Club } from "./club-context";
export { useClub, type Club } from "./club-context";

function toClubs(rows: ActiveMembershipRow[]): Club[] {
  return sortClubsByName(rows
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
    }));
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
  { id: DEMO_CLUB.id, name: DEMO_CLUB.name, slug: DEMO_CLUB.slug, role: DEMO_CLUB.role },
];
const NO_CLUBS: Club[] = [];

export function clubSlugFromPath(pathname: string) {
  return pathname.match(/^\/c\/([^/]+)/)?.[1];
}

export function ClubProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = clubSlugFromPath(pathname);
  const demo = !cfBackend && !process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cached = useSyncExternalStore(noSubscription, readClubsCache, () => null);
  const [session, setSession] = useState<{ accountId: string | null } | null>(
    demo ? { accountId: "demo-user" } : null,
  );
  const [fetched, setFetched] = useState<ClubsSnapshot | null>(null);
  const [failure, setFailure] = useState<{ accountId: string } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [revision, setRevision] = useState(0);
  const accountId = session ? session.accountId : cfBackend ? null : (cached?.accountId ?? null);

  useEffect(() => {
    if (demo) return;
    const apply = (nextId: string | null) => {
      setUnavailable(false);
      setSession((current) =>
        current && current.accountId === nextId ? current : { accountId: nextId },
      );
      if (!nextId) {
        writeClubsCache(null);
        setFetched(null);
        setFailure(null);
      }
    };
    const cf = webCf();
    if (cf)
      return watchCfSession(cf.auth, (change) => {
        if (change.status === "unavailable") setUnavailable(true);
        else apply(change.event === "SIGNED_OUT" ? null : change.session?.userId || null);
      });
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event, next) => apply(event === "SIGNED_OUT" ? null : next?.user.id || null));
    return () => subscription.unsubscribe();
  }, [demo]);

  const sessionAccountId = session?.accountId ?? null;
  useEffect(() => {
    if (demo || !sessionAccountId) return;
    let active = true;
    const port = createDataPort();
    const load = async () => {
      try {
        const rows = await readActiveMembershipRows(port.database, sessionAccountId);
        if (!active) return;
        const next = toClubs(rows);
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
    const unsubscribe = port.realtime.watch(
      [{ event: "*", table: "club_memberships", filter: `user_id=eq.${sessionAccountId}` }],
      { onChange: () => void load() },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [demo, sessionAccountId, revision]);

  const known =
    fetched?.accountId === accountId ? fetched : cached?.accountId === accountId ? cached : null;
  const clubs = demo ? DEMO_CLUBS : accountId && known ? known.clubs : NO_CLUBS;
  const failed = unavailable || Boolean(accountId && failure?.accountId === accountId);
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
