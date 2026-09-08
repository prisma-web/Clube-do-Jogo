"use client";
import { useEffect, useState } from "react";
import { useClub } from "./club-provider";
import { createClient } from "@/lib/supabase/client";
export function ClubPlanPanel() {
  const { club } = useClub();
  const id = club?.id;
  const [state, setState] = useState<{
    premium: boolean;
    max_members: number;
    max_votes_per_member: number;
    members: number;
    end: string | null;
    in_grace?: boolean;
    grace_until?: string;
  } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const db = createClient();
    void Promise.all([
      db.rpc("club_capabilities", { target_club: id }),
      db
        .from("club_memberships")
        .select("user_id", { count: "exact", head: true })
        .eq("club_id", id)
        .eq("status", "active"),
      db
        .from("club_boosts")
        .select("ends_at")
        .eq("club_id", id)
        .is("revoked_at", null)
        .order("ends_at", { ascending: false })
        .limit(1),
    ]).then(([cap, members, boost]) => {
      if (alive && !cap.error)
        setState({
          ...cap.data,
          members: members.count || 0,
          end: boost.data?.[0]?.ends_at || null,
        });
    });
    return () => {
      alive = false;
    };
  }, [id]);
  if (!state) return null;
  return (
    <section className="rounded-xl border border-white/15 p-5">
      <h2 className="font-bold">
        {state.premium ? "Clube premium" : "Clube gratuito"}
      </h2>
      <p className="mt-2 text-sm">
        {state.members}/{state.max_members} membros · até{" "}
        {state.max_votes_per_member} jogos por pessoa na votação
      </p>
      {state.end && (
        <p className="mt-2 text-sm text-zinc-400">
          Premium {state.premium ? "até" : "encerrado em"}{" "}
          {new Date(state.end).toLocaleDateString("pt-BR")}
        </p>
      )}
      {state.in_grace && state.grace_until && (
        <p className="mt-3 text-sm text-amber-200">
          Período de tolerância até{" "}
          {new Date(state.grace_until).toLocaleDateString("pt-BR")}. Renove para
          manter os limites ampliados.
        </p>
      )}
      {state.members > state.max_members && (
        <p className="mt-3 text-sm text-amber-200">
          O clube está acima do limite atual. Ninguém será removido, mas novos
          convites não podem ser aceitos até liberar espaço ou renovar o
          premium.
        </p>
      )}
    </section>
  );
}
