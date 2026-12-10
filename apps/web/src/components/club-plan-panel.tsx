"use client";
import { useClub } from "./club-provider";
import { createClient } from "@/lib/supabase/client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Counts } from "./ui/counts";
import { Notice } from "./ui/form";
import { Skeleton } from "./ui/skeleton";
import { queryKeys, readClubPlan } from "@clube-do-jogo/data";
import { clubPlanEndLabel, clubPlanUsage, type ClubPlan } from "@clube-do-jogo/domain/club-admin";
import { formatNumericDay } from "@clube-do-jogo/domain/when";

type Plan = ClubPlan;

export function ClubPlanPanel() {
  const { club } = useClub();
  const id = club?.id;
  const query = useStaleQuery<Plan>(
    queryKeys.clubPlan,
    () => readClubPlan(createClient(), id!),
    Boolean(id),
  );
  const state = query.data;
  if (!state) return query.status === "error" ? null : <Skeleton className="h-[5.75rem] w-full rounded-card" />;
  const usage = clubPlanUsage(state);
  const endLabel = clubPlanEndLabel(state);
  return (
    <section className="space-y-3">
      <div className="card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-headline text-label">{state.premium ? "Clube premium" : "Clube gratuito"}</h2>
          {endLabel && <span className="text-footnote text-label-2">{endLabel}</span>}
        </div>
        <Counts
          className="mt-2"
          items={[
            { value: `${state.members}/${state.max_members}`, label: "membros" },
            { value: state.max_votes_per_member ?? "Sem limite", label: "jogos por pessoa na votação" },
          ]}
        />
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
          Até {formatNumericDay(state.grace_until)}. Renove para manter os limites ampliados.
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
