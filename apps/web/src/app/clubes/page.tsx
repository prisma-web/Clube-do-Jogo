"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, CloudOff, KeyRound, Plus, Settings2 } from "lucide-react";
import Link from "@/components/app-link";
import { useClub, type Club } from "@/components/club-provider";
import { ClubMark } from "@/components/club-switcher";
import { CreateClubSheet, JoinClubSheet } from "@/components/club/club-sheets";
import { clubHomeHref } from "@/lib/sections";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";

const roleLabel: Record<Club["role"], string> = {
  owner: "Dono",
  admin: "Administrador",
  member: "Membro",
};

function ClubListSkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-label="Carregando clubes">
      {[0, 1].map((index) => (
        <div key={index} className="flex h-[3.75rem] items-center gap-3 px-4">
          <Skeleton className="size-9 rounded-[30%]" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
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
    <Page width="sm">
      <PageHeader title="Clubes" subtitle="Jogue com grupos diferentes. Sua biblioteca continua sendo sua." />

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
              <div className="card overflow-hidden">
                <ul className="divide-y divide-separator">
                  {clubs.map((club) => (
                    <li key={club.id} className="flex min-h-[3.75rem] items-center">
                      <Link
                        href={clubHomeHref(club.slug)}
                        className="flex min-h-[3.75rem] min-w-0 flex-1 items-center gap-3 pl-4 pr-2 transition-colors hover:bg-fill-4 active:bg-fill-3"
                      >
                        <ClubMark club={club} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body text-label">{club.name}</span>
                          <span className="block text-subhead text-label-2">{roleLabel[club.role]}</span>
                        </span>
                        <ChevronRight aria-hidden className="size-4 shrink-0 text-label-4" />
                      </Link>
                      <Link
                        href={`/c/${club.slug}/configuracoes`}
                        aria-label={`Gerenciar ${club.name}`}
                        title="Gerenciar clube"
                        className="mr-1.5 grid size-11 shrink-0 place-items-center text-label-2 transition-colors hover:text-label"
                      >
                        <Settings2 aria-hidden className="size-5" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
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

      <ListSection>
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
