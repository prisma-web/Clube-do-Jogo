"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";
import { ClubContext, type Club } from "./club-context";
export { useClub, type Club } from "./club-context";

type MembershipRow = {
  role: Club["role"];
  clubs: {
    id: string;
    name: string;
    slug: string;
    club_settings?: { timezone?: string } | { timezone?: string }[] | null;
  } | null;
};

function toClubs(rows: MembershipRow[]): Club[] {
  return rows
    .filter((row) => row.clubs)
    .map((row) => {
      const settings = row.clubs!.club_settings;
      const timezone = Array.isArray(settings)
        ? settings[0]?.timezone
        : settings?.timezone;
      return {
        id: row.clubs!.id,
        name: row.clubs!.name,
        slug: row.clubs!.slug,
        role: row.role,
        timezone,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
}

export function ClubProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = pathname.match(/^\/c\/([^/]+)/)?.[1];
  const demo = !process.env.NEXT_PUBLIC_SUPABASE_URL;
  const [clubs, setClubs] = useState<Club[]>(
    demo
      ? [
          {
            id: "00000000-0000-4000-8000-000000000001",
            name: "Clube do Jogo",
            slug: "clube-do-jogo",
            role: "owner",
          },
        ]
      : [],
  );
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(
    demo ? "demo-user" : null,
  );
  const [revision, setRevision] = useState(0);

  // The signed-in user comes from the local session (no network call); RLS enforces access.
  useEffect(() => {
    if (demo) return;
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const nextId = session?.user.id || null;
      // TOKEN_REFRESHED and the SIGNED_IN emitted on every tab focus keep the same user:
      // nothing to reload. Only a different account (or sign-out) changes the club list.
      setAccountId((current) => (current === nextId ? current : nextId));
      if (!nextId || event === "SIGNED_OUT") {
        setClubs([]);
        setError(null);
        setLoading(false);
      }
    });
    return () => subscription.unsubscribe();
  }, [demo]);

  useEffect(() => {
    if (demo || !accountId) return;
    let active = true;
    const supabase = createClient();
    const load = async () => {
      try {
        // Memberships, clubs and each club's timezone in one request.
        const { data, error } = await supabase
          .from("club_memberships")
          .select("role,clubs(id,name,slug,club_settings(timezone))")
          .eq("user_id", accountId)
          .eq("status", "active");
        if (error) throw error;
        if (!active) return;
        const next = toClubs((data || []) as unknown as MembershipRow[]);
        setError(null);
        // Keep the same array (and club objects) when nothing changed, so consumers that
        // depend on `club` do not reload or reset their forms.
        setClubs((current) =>
          JSON.stringify(current) === JSON.stringify(next) ? current : next,
        );
        setLoading(false);
      } catch {
        if (!active) return;
        setError("Não foi possível carregar seus clubes. Tente novamente.");
        setLoading(false);
      }
    };
    void load();
    // Only this user's own memberships matter for the club list (join, leave, role change,
    // removal). Other members joining the club must not reload it.
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase.channel(`my-club-memberships:${accountId}`).on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "club_memberships",
          filter: `user_id=eq.${accountId}`,
        },
        () => void load(),
      ),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [demo, accountId, revision]);

  const club = (slug ? clubs.find((c) => c.slug === slug) : null) || null;
  return (
    <ClubContext.Provider
      value={{
        clubId: club?.id || null,
        club,
        clubs,
        loading: loading && !error,
        error,
        accountId,
        refresh: () => setRevision((r) => r + 1),
      }}
    >
      {children}
    </ClubContext.Provider>
  );
}
