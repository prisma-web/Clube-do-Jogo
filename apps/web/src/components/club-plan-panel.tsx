"use client";
import { useClub } from "./club-provider";
import { createClient } from "@/lib/supabase/client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Notice } from "./ui/form";
import { Skeleton } from "./ui/skeleton";

type Plan = {
  premium: boolean;
  max_members: number;
  max_votes_per_member: number | null;
  members: number;
  end: string | null;
  in_grace?: boolean;
  grace_until?: string;
};

export function ClubPlanPanel() {
  const { club } = useClub();
  const id = club?.id;
  const query = useStaleQuery<Plan>(
    "club-plan",
    async () => {
      const db = createClient();
      const [cap, members, boost] = await Promise.all([
        db.rpc("club_capabilities", { target_club: id! }),
        db.from("club_memberships").select("user_id", { count: "exact", head: true }).eq("club_id", id!).eq("status", "active"),
        db.from("club_boosts").select("ends_at").eq("club_id", id!).is("revoked_at", null).order("ends_at", { ascending: false }).limit(1),
      ]);
      if (cap.error) throw cap.error;
      return { ...(cap.data as object), members: members.count || 0, end: boost.data?.[0]?.ends_at || null } as Plan;
    },
    Boolean(id),
  );
  const state = query.data;
  if (!state) return query.status === "error" ? null : <Skeleton className="h-[5.75rem] w-full rounded-card" />;
  const usage = Math.min(1, state.members / Math.max(1, state.max_members));
  return (
    <section className="space-y-3">
      <div className="card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-headline text-label">{state.premium ? "Clube premium" : "Clube gratuito"}</h2>
          {state.end && (
            <span className="text-footnote text-label-2">
              Premium {state.premium ? "até" : "encerrado em"} {new Date(state.end).toLocaleDateString("pt-BR")}
            </span>
          )}
        </div>
        <p className="mt-1 text-subhead text-label-2">
          <span className="tabular">
            {state.members} de {state.max_members}
          </span>{" "}
          membros ·{" "}
          {state.max_votes_per_member === null
            ? "votação sem limite de jogos"
            : `até ${state.max_votes_per_member} jogos por pessoa na votação`}
        </p>
        <div
          role="meter"
          aria-label="Vagas ocupadas"
          aria-valuemin={0}
          aria-valuemax={state.max_members}
          aria-valuenow={state.members}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-fill-2"
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${usage * 100}%` }} />
        </div>
      </div>
      {state.in_grace && state.grace_until && (
        <Notice tone="warning" title="Período de tolerância">
          Até {new Date(state.grace_until).toLocaleDateString("pt-BR")}. Renove para manter os limites ampliados.
        </Notice>
      )}
      {state.members > state.max_members && (
        <Notice tone="warning" title="Clube acima do limite">
          Ninguém será removido, mas novos convites não podem ser aceitos até liberar espaço ou renovar o premium.
        </Notice>
      )}
    </section>
  );
}
