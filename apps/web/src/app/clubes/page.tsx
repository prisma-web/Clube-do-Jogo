"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, CloudOff, Settings2 } from "lucide-react";
import { maskInviteCodeInput, parseInviteInput, type RedeemedClubInvite } from "@clube-do-jogo/domain/invites";
import Link from "@/components/app-link";
import { useClub, type Club } from "@/components/club-provider";
import { ClubMark } from "@/components/club-switcher";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
import { clubErrorMessage } from "@/lib/club-errors";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { Page, PageHeader } from "@/components/ui/page";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";

const roleLabel: Record<Club["role"], string> = {
  owner: "Dono",
  admin: "Administrador",
  member: "Membro",
};

/** URL slug: ASCII letters and digits from the name, or a neutral base for other scripts. */
function clubSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 45)
    .replace(/-$/, "");
  return `${base.length >= 3 ? base : "clube"}-${crypto.randomUUID().slice(0, 8)}`;
}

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
  const { isDemo } = useApp();
  const router = useRouter();
  const toast = useToast();
  const wantsCode = useSearchParams().get("entrar") === "codigo";
  const codeField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  // "Entrar com código" (seletor de clubes): leva o foco direto ao campo.
  useEffect(() => {
    if (wantsCode) codeField.current?.focus();
  }, [wantsCode]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const clubName = name.trim().replace(/\s+/g, " ");
    if (clubName.length < 2) {
      setError("O nome do clube precisa ter pelo menos 2 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error("Configure o ambiente de autenticação local para criar clubes.");
      const { data, error } = await createClient().rpc("create_club", {
        club_name: clubName,
        club_slug: clubSlug(clubName),
      });
      if (error) throw new Error(clubErrorMessage(error, "Não foi possível criar o clube. Tente novamente."));
      refresh();
      router.push(`/c/${data.slug}/jogo-do-mes`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível criar.");
    } finally {
      setBusy(false);
    }
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    const input = parseInviteInput(code);
    if (!input) {
      setJoinError("Confira o código: são 8 letras e números, como K7QX-M2PA.");
      return;
    }
    setJoining(true);
    setJoinError("");
    try {
      if (isDemo) throw new Error("Configure o ambiente de autenticação local para entrar em clubes.");
      const { data, error } = await createClient().rpc("redeem_club_invite", { token_or_code: input.value });
      if (error) throw new Error(clubErrorMessage(error, "Não foi possível usar este código. Tente novamente."));
      const joined = data as RedeemedClubInvite | null;
      if (!joined) throw new Error("Convite não encontrado. Confira o código com quem convidou.");
      refresh();
      toast.show({
        message: joined.already_member ? `Você já participa de ${joined.name}` : `Você entrou em ${joined.name}`,
      });
      router.push(`/c/${joined.slug}/jogo-do-mes`);
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : "Não foi possível entrar.");
    } finally {
      setJoining(false);
    }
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
                        href={`/c/${club.slug}/jogo-do-mes`}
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

      <form onSubmit={join} className="card space-y-3 p-4">
        <div>
          <h2 className="text-headline text-label">Entrar com código</h2>
          <p className="mt-0.5 text-subhead text-label-2">Peça o código de 8 caracteres a quem convidou.</p>
        </div>
        <TextField
          ref={codeField}
          label="Código do convite"
          value={code}
          onChange={(event) => setCode(maskInviteCodeInput(event.target.value))}
          placeholder="K7QX-M2PA"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className="tabular tracking-[0.12em]"
          error={joinError || undefined}
        />
        <Button type="submit" variant="tinted" block loading={joining} disabled={!code.trim()}>
          Entrar no clube
        </Button>
      </form>

      <form onSubmit={create} className="card space-y-3 p-4">
        <div>
          <h2 className="text-headline text-label">Criar clube</h2>
          <p className="mt-0.5 text-subhead text-label-2">Você vira o dono e convida quem quiser.</p>
        </div>
        <TextField
          label="Nome do clube"
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" block loading={busy}>
          Criar clube
        </Button>
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Page>
  );
}
