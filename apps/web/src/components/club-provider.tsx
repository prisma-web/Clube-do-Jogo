"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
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
  useEffect(() => {
    if (demo) return;
    let active = true;
    let generation = 0;
    const supabase = createClient();
    const load = async () => {
      const current = ++generation;
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          if (active && current === generation) {
            setClubs([]);
            setAccountId(null);
            setLoading(false);
          }
          return;
        }
        const { data, error } = await supabase
          .from("club_memberships")
          .select("role,clubs(id,name,slug)")
          .eq("user_id", user.id)
          .eq("status", "active");
        const { data: settings } = await supabase
          .from("club_settings")
          .select("club_id,timezone");
        if (error) throw error;
        if (active && current === generation) {
          setError(null);
          setAccountId(user.id);
          setClubs(
            error
              ? []
              : (data || [])
                  .filter((row) => row.clubs)
                  .map((row) => {
                    const club = {
                      ...row.clubs,
                      role: row.role,
                    } as unknown as Club;
                    return {
                      ...club,
                      timezone: settings?.find((s) => s.club_id === club.id)
                        ?.timezone,
                    };
                  }),
          );
          setLoading(false);
        }
      } catch {
        if (active && current === generation) {
          setClubs([]);
          setError("Não foi possível carregar seus clubes. Tente novamente.");
          setLoading(false);
        }
      }
    };
    void load();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setAccountId(session?.user.id || null);
      if (event === "SIGNED_OUT") {
        generation++;
        setClubs([]);
        setError(null);
        setLoading(false);
      }
      setTimeout(() => void load(), 0);
    });
    const channel = supabase
      .channel("my-club-memberships")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "club_memberships" },
        () => void load(),
      )
      .subscribe();
    return () => {
      active = false;
      subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [demo, revision]);
  const club = (slug ? clubs.find((c) => c.slug === slug) : null) || null;
  return (
    <ClubContext.Provider
      value={{
        clubId: club?.id || null,
        club,
        clubs,
        loading,
        error,
        accountId,
        refresh: () => setRevision((r) => r + 1),
      }}
    >
      {children}
    </ClubContext.Provider>
  );
}
export function useClub() {
  return useContext(ClubContext);
}
