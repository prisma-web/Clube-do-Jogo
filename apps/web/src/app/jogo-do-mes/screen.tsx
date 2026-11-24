"use client";
import { useClub } from "@/components/club-provider";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/app-link";
import { CalendarClock, ChevronRight, CloudOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchGameOfMonth } from "@/lib/data";
import { formatCycle } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "@/components/app-provider";
import { Timeline } from "@/components/timeline";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { Segmented } from "@/components/ui/segmented";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useTabParam } from "@/components/ui/use-tab-param";

const tabFallback = () => <Skeleton className="h-64 w-full rounded-card" />;
// Progress and notes (react-virtuoso) are not on the default tab: load them on demand.
const ProgressList = dynamic(
  () => import("@/components/progress-list").then((mod) => mod.ProgressList),
  { loading: tabFallback },
);
const NotesChat = dynamic(
  () => import("@/components/notes-chat").then((mod) => mod.NotesChat),
  { loading: tabFallback },
);

const tabs = [
  { value: "timeline", label: "Conversa" },
  { value: "progress", label: "Progresso" },
  { value: "notes", label: "Anotações" },
] as const;

/** Mesma geometria do cabeçalho pronto, para o conteúdo chegar sem salto. */
function CycleSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando o jogo do ciclo">
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:gap-6">
        <Skeleton className="aspect-[3/4] w-40 rounded-card sm:w-44" />
        <div className="flex w-full flex-1 flex-col items-center gap-2.5 sm:items-start">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-10 w-full max-w-md" />
        </div>
      </div>
      <Skeleton className="h-10 w-full rounded-button" />
      <Skeleton className="h-64 w-full rounded-card" />
    </div>
  );
}

export function GameOfMonthScreen() {
  const { clubId, club } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { selectedMonth, isHistorical, isDemo, isAdmin, clubRevision, cycles } = useApp();
  const noCycleYet = Boolean(clubId) && cycles.length === 0;
  const query = useStaleQuery(
    `game-of-month:${selectedMonth}`,
    () =>
      isDemo
        ? Promise.resolve(cycles.find((item) => item.month === selectedMonth)?.game || null)
        : fetchGameOfMonth(supabase, selectedMonth, false),
    !noCycleYet,
    { revision: clubRevision },
  );
  const game = query.data;
  const [activeTab, setActiveTab] = useTabParam("section", ["timeline", "progress", "notes"] as const, "timeline");

  if (query.status === "error")
    return (
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar o jogo do ciclo"
        action={
          <Button variant="tinted" onClick={() => void query.refresh()}>
            Tentar novamente
          </Button>
        }
      />
    );

  if (!noCycleYet && game === undefined)
    return (
      <Page>
        <DelayedSkeleton loading fallback={<CycleSkeleton />} />
      </Page>
    );

  if (!game)
    return (
      <EmptyState
        icon={<CalendarClock />}
        title={
          noCycleYet && isAdmin
            ? "Escolha o primeiro jogo do clube"
            : noCycleYet
              ? "O clube ainda não começou"
              : "Jogo ainda não definido"
        }
        message={
          noCycleYet && isAdmin
            ? "Abra um jogo no catálogo e toque em “Gerenciar jogo do clube” para iniciar o primeiro ciclo."
            : noCycleYet
              ? "Quando um administrador escolher o primeiro jogo, ele aparece aqui."
              : `Um administrador ainda não definiu o jogo de ${formatCycle(cycles, selectedMonth)}.`
        }
        action={
          noCycleYet && isAdmin && club ? (
            <ButtonLink href={`/c/${club.slug}/jogos`}>Abrir catálogo</ButtonLink>
          ) : undefined
        }
      />
    );

  const cover = game.image_url?.trim() || null;
  return (
    <Page>
      <section className="relative isolate">
        {/* Luz ambiente: a própria capa, bem desfocada e esmaecida até o fundo do tema. Só decoração. */}
        {cover && (
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-x-4 -top-6 bottom-0 -z-10 overflow-hidden [mask-image:radial-gradient(90%_100%_at_50%_0%,#000_20%,transparent_78%)] sm:-inset-x-16"
          >
            <img src={cover} alt="" className="size-full scale-125 object-cover opacity-35 blur-3xl saturate-150" />
          </div>
        )}
        <div className="flex flex-col items-center gap-4 pt-2 text-center sm:flex-row sm:items-end sm:gap-6 sm:text-left">
          <Link
            href={`/jogos/${game.id}`}
            className="block w-40 shrink-0 rounded-card shadow-[var(--glass-shadow-lg)] transition-transform duration-200 hover:-translate-y-0.5 sm:w-44"
          >
            <Poster eager src={cover} title={game.title} className="w-full rounded-card" />
          </Link>
          <div className="min-w-0 flex-1 sm:pb-1">
            <p className="text-footnote font-medium text-label-2">
              Jogo de {formatCycle(cycles, selectedMonth)}
              {isHistorical && " · encerrado"}
            </p>
            <h1 className="font-display mt-1 text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">
              {game.title}
            </h1>
            {game.description && (
              <p className="mx-auto mt-2 line-clamp-2 max-w-md text-subhead text-label-2 sm:mx-0">
                {game.description}
              </p>
            )}
            <Link
              href={`/jogos/${game.id}`}
              className="mt-1 inline-flex min-h-11 items-center gap-0.5 text-subhead font-medium text-accent-text"
            >
              Ver ficha do jogo
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <Segmented
        label="Seções do jogo do ciclo"
        value={activeTab}
        onChange={setActiveTab}
        options={tabs}
        className="flex w-full"
      />

      {/* A troca de aba é instantânea (sem animação de conteúdo); cada aba reserva sua altura. */}
      <div className="min-h-[50dvh]">
        {activeTab === "timeline" && <Timeline game={game} />}
        {activeTab === "progress" && (
          <ProgressList game={game} snapshotMonth={isHistorical ? selectedMonth : undefined} />
        )}
        {activeTab === "notes" && (
          <NotesChat game={game} snapshotMonth={isHistorical ? selectedMonth : undefined} />
        )}
      </div>
    </Page>
  );
}
