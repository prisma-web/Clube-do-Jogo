"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { DEMO_CLUB, readActiveMembershipRows, sortClubsByName, type ActiveMembershipRow } from "@clube-do-jogo/data";
import { createDataPort } from "@/lib/supabase/client";
import { clearAccountCache, readAccountCache, writeAccountCache } from "@/lib/account-cache";
import { cfBackend } from "@/lib/cf-backend";
import { watchWebSession } from "@/lib/web-session";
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
  const saved = readAccountCache<Club[]>(CLUBS_CACHE_KEY);
  cachedSnapshot = saved && Array.isArray(saved.value) ? { accountId: saved.accountId, clubs: saved.value } : null;
  return cachedSnapshot;
}

function writeClubsCache(snapshot: ClubsSnapshot | null) {
  cachedSnapshot = snapshot;
  if (snapshot) writeAccountCache(CLUBS_CACHE_KEY, snapshot.accountId, snapshot.clubs);
  else clearAccountCache(CLUBS_CACHE_KEY);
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
    let lost = false;
    const apply = (nextId: string | null) => {
      if (lost) setRevision((r) => r + 1);
      lost = false;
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
    return watchWebSession((change) => {
      if (change.status === "unavailable") {
        lost = true;
        setUnavailable(true);
      } else apply(change.event === "SIGNED_OUT" ? null : change.session?.userId || null);
    });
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
          const snapshot =
            previous && JSON.stringify(previous.clubs) === JSON.stringify(next)
              ? previous
              : { accountId: sessionAccountId, clubs: next };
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
  const club = (slug ? clubs.find((c) => c.slug === slug) : null) || null;
  const confirmed = fetched?.accountId === accountId;
  const answered = confirmed || (slug ? Boolean(club) : clubs.length > 0);
  const loading = !demo && !answered && !failed && (session ? Boolean(session.accountId) : true);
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
