"use client";

import { CloudOff, UsersRound } from "lucide-react";
import { useClub } from "@/components/club-provider";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";

/** Reserva a altura da tela do clube enquanto a lista de clubes chega (só na primeira visita da aba). */
function ClubSkeleton() {
  return (
    <div className="mx-auto min-h-[70dvh] w-full max-w-2xl space-y-6" aria-label="Abrindo clube">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-64 w-full rounded-card" />
      <Skeleton className="h-11 w-full rounded-button" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}

export default function ClubLayout({ children }: { children: React.ReactNode }) {
  const { club, loading, error, refresh } = useClub();
  if (club) return children;
  if (error)
    return (
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível abrir o clube"
        message={error}
        action={
          <Button variant="tinted" onClick={refresh}>
            Tentar novamente
          </Button>
        }
      />
    );
  return (
    <DelayedSkeleton loading={loading} fallback={<ClubSkeleton />}>
      <EmptyState
        icon={<UsersRound />}
        title="Clube indisponível"
        message="Você não participa deste clube ou ele foi arquivado. Confira seu convite ou escolha um dos seus clubes."
        action={<ButtonLink href="/clubes">Ver meus clubes</ButtonLink>}
      />
    </DelayedSkeleton>
  );
}
