"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CloudOff, KeyRound, Plus } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { CreateClubSheet, JoinClubSheet } from "@/components/club/club-sheets";
import {
  ClubShowcaseCard,
  ClubShowcaseSkeleton,
  type ClubCardSummary,
} from "@/components/club/club-showcase-card";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { DelayedSkeleton } from "@/components/ui/skeleton";

const CLUB_CARDS_KEY = "club-cards";

function ClubListSkeleton() {
  return (
    <div className="grid gap-4 min-[900px]:grid-cols-2" aria-label="Carregando clubes">
      <ClubShowcaseSkeleton />
      <ClubShowcaseSkeleton />
    </div>
  );
}

// useSearchParams precisa de um limite de Suspense para a página poder ser pré-renderizada.
export default function ClubsRoute() {
  return (
    <Suspense>
      <ClubsPage />
    </Suspense>
  );
}

function ClubsPage() {
  const { clubs, refresh, error: loadError, loading } = useClub();
  const { isDemo } = useApp();
  // Member count, the cycle's game and progress of every club in one request.
  const cards = useStaleQuery<ClubCardSummary[]>(
    `${CLUB_CARDS_KEY}:${clubs.map((club) => club.id).join(",")}`,
    async () => {
      if (isDemo) return [];
      const { data, error } = await createClient().rpc("my_club_cards");
      if (error) throw error;
      return (data || []) as unknown as ClubCardSummary[];
    },
    clubs.length > 0,
    { persist: true, keepPrevious: true },
  );
  const summaries = new Map((cards.data || []).map((card) => [card.club_id, card]));
  const router = useRouter();
  const wantsCode = useSearchParams().get("entrar") === "codigo";
  // "Entrar com código" (links antigos com ?entrar=codigo) já abre a folha.
  const [flow, setFlow] = useState<"join" | "create" | null>(wantsCode ? "join" : null);

  function closeFlow(open: boolean) {
    if (open) return;
    setFlow(null);
    if (wantsCode) router.replace("/clubes", { scroll: false });
  }

  return (
    <Page width="lg">
      <PageHeader title="Clubes" />

      <section aria-label="Seus clubes" className="min-h-[7.5rem]">
        {loadError && !clubs.length ? (
          <EmptyState
            compact
            icon={<CloudOff />}
            title="Não foi possível carregar seus clubes"
            action={
              <Button variant="tinted" size="sm" onClick={refresh}>
                Tentar novamente
              </Button>
            }
          />
        ) : (
          <DelayedSkeleton loading={loading} fallback={<ClubListSkeleton />}>
            {clubs.length ? (
              <ul className="grid gap-4 min-[900px]:grid-cols-2">
                {clubs.map((club) => (
                  <li key={club.id}>
                    <ClubShowcaseCard
                      club={club}
                      summary={
                        // Unknown (demo mode, a failed request, a club joined a moment ago): the banner only.
                        summaries.get(club.id) || (cards.data || cards.error ? null : undefined)
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="card px-4 py-5">
                <p className="text-headline text-label">Você ainda não está em um clube</p>
                <p className="mt-1 text-subhead text-label-2">
                  Crie o seu, entre com o código de um amigo ou abra um link de convite. A biblioteca pessoal
                  funciona mesmo sem clube.
                </p>
              </div>
            )}
          </DelayedSkeleton>
        )}
      </section>

      {/* On desktop the actions line up with the first column of cards. */}
      <ListSection className="min-[900px]:max-w-[calc(50%-0.5rem)]">
        <ListRow
          leading={<KeyRound aria-hidden className="size-5" />}
          title="Entrar com código"
          subtitle="O código de 8 caracteres de quem convidou"
          chevron
          onClick={() => setFlow("join")}
        />
        <ListRow
          leading={<Plus aria-hidden className="size-5" />}
          title="Criar clube"
          subtitle="Você vira o dono e convida quem quiser"
          chevron
          onClick={() => setFlow("create")}
        />
      </ListSection>

      <JoinClubSheet open={flow === "join"} onOpenChange={closeFlow} />
      <CreateClubSheet open={flow === "create"} onOpenChange={closeFlow} />
    </Page>
  );
}
