"use client";

import { CloudOff, UsersRound } from "lucide-react";
import { useClub } from "@/components/club-provider";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ClubSkeleton } from "@/components/ui/route-skeletons";
import { DelayedSkeleton } from "@/components/ui/skeleton";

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
