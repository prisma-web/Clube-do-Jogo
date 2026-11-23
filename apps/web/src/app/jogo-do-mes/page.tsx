"use client";
import { useClub } from "@/components/club-provider";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/app-link";
import * as Tabs from "@radix-ui/react-tabs";
import { gameCoverUrl } from "@clube-do-jogo/domain";
import {
  CalendarClock,
  Crown,
  ListChecks,
  MessageCircle,
  NotebookPen,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchGameOfMonth } from "@/lib/data";
import { formatCycle } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "@/components/app-provider";
import { Timeline } from "@/components/timeline";
import { Skeleton } from "@/components/ui/skeleton";
import { useUrlTab } from "@/hooks/use-url-state";

const tabFallback = () => <Skeleton className="h-64 w-full rounded-3xl" />;
// Progress and notes (react-virtuoso) are not on the default tab: load them on demand.
const ProgressList = dynamic(
  () => import("@/components/progress-list").then((mod) => mod.ProgressList),
  { loading: tabFallback },
);
const NotesChat = dynamic(
  () => import("@/components/notes-chat").then((mod) => mod.NotesChat),
  { loading: tabFallback },
);

export default function GameOfMonthPage() {
  const { clubId, club } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { selectedMonth, isHistorical, isDemo, isAdmin, clubRevision, cycles } =
    useApp();
  const noCycleYet = Boolean(clubId) && cycles.length === 0;
  const {
    data: game,
    isInitialLoading,
    error,
    refresh,
  } = useStaleQuery(
    `game-of-month:${selectedMonth}`,
    () =>
      isDemo
        ? Promise.resolve(
            cycles.find((item) => item.month === selectedMonth)?.game || null,
          )
        : fetchGameOfMonth(supabase, selectedMonth, false),
    !noCycleYet,
    { revision: clubRevision },
  );
  const [activeTab, setActiveTab] = useUrlTab(
    "section",
    ["timeline", "progress", "notes"] as const,
    "timeline",
  );

  if (isInitialLoading)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Skeleton className="mx-auto aspect-[3/4] w-44 rounded-3xl" />
        <Skeleton className="mx-auto h-9 w-64" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );

  if (error && game === undefined)
    return (
      <div
        role="alert"
        className="mx-auto grid min-h-[65dvh] max-w-xl place-items-center text-center"
      >
        <div>
          <CalendarClock className="mx-auto size-10 text-zinc-700" />
          <h1 className="mt-4 text-xl font-black">
            Não foi possível carregar o jogo do ciclo
          </h1>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-4 h-10 rounded-xl border border-white/10 px-4 text-xs font-bold"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );

  if (!game)
    return (
      <div className="mx-auto grid min-h-[65dvh] max-w-xl place-items-center text-center">
        <div>
          <CalendarClock className="mx-auto size-10 text-zinc-700" />
          <h1 className="mt-4 text-xl font-black">
            {noCycleYet && isAdmin
              ? "Escolha o primeiro jogo do clube"
              : noCycleYet
                ? "O clube ainda não começou"
                : "Jogo ainda não definido"}
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-500">
            {noCycleYet && isAdmin ? (
              <>
                Abra um jogo no catálogo e toque em “Gerenciar jogo do clube”
                para iniciar o primeiro ciclo.
              </>
            ) : noCycleYet ? (
              <>
                Quando um administrador escolher o primeiro jogo, ele aparece
                aqui.
              </>
            ) : (
              <>
                Um administrador ainda não definiu o jogo de{" "}
                {formatCycle(cycles, selectedMonth)}.
              </>
            )}
          </p>
          {noCycleYet && isAdmin && club && (
            <Link
              href={`/c/${club.slug}/jogos`}
              className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-violet-600 px-4 text-xs font-extrabold"
            >
              Abrir catálogo
            </Link>
          )}
        </div>
      </div>
    );

  const hasMoreDescription = game.description.length > 150;

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <section className="game-month-hero relative mx-auto mb-5 flex overflow-hidden rounded-[28px] border border-white/[0.08] bg-zinc-950 px-4 pb-7 pt-6 text-center shadow-[0_20px_70px_rgba(0,0,0,.28)] sm:px-8 sm:pb-10 sm:pt-9">
        <div
          className="game-month-backdrop pointer-events-none absolute -inset-[10%] scale-110"
          aria-hidden="true"
        >
          <img
            src={gameCoverUrl(game.image_url)}
            alt=""
            className="size-full object-cover opacity-100 blur-sm brightness-[.64] saturate-[1.5]"
          />
        </div>
        <div
          className="game-month-shade pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_22%,rgba(8,8,10,.22),rgba(8,8,10,.46)_48%,rgba(8,8,10,.86)_100%),linear-gradient(90deg,rgba(8,8,10,.50),transparent_50%,rgba(8,8,10,.50))]"
          aria-hidden="true"
        />
        <div
          className="game-month-tint pointer-events-none absolute inset-0 bg-violet-950/20 mix-blend-multiply"
          aria-hidden="true"
        />
        <div className="game-month-content relative flex w-full flex-col items-center justify-start">
          <div className="game-month-chip relative isolate mb-4 inline-flex items-center gap-2 overflow-hidden rounded-full border border-amber-300/35 bg-[linear-gradient(145deg,rgba(255,221,108,.28),rgba(120,53,15,.28))] px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.17em] text-amber-200 shadow-[0_5px_14px_rgba(0,0,0,.3),inset_1px_1px_1px_rgba(255,255,255,.3),inset_-1px_-2px_2px_rgba(0,0,0,.3)] before:absolute before:inset-x-2 before:top-0 before:h-px before:bg-white/45 sm:text-[11px]">
            <Crown className="relative size-4 fill-amber-300/35 stroke-amber-100" />
            Jogo de {formatCycle(cycles, selectedMonth)}
          </div>
          <Link
            href={`/jogos/${game.id}`}
            className="group mx-auto block w-fit"
          >
            <div className="game-month-cover mx-auto aspect-[3/4] overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 shadow-2xl shadow-black/70 transition duration-300 group-hover:-translate-y-1">
              <img
                src={gameCoverUrl(game.image_url)}
                alt={`Capa de ${game.title}`}
                className="size-full object-cover"
              />
            </div>
            <h1 className="game-month-title mx-auto mt-4 max-w-xl text-3xl font-black tracking-[-0.03em] text-white [text-shadow:0_2px_18px_rgba(0,0,0,.9)] sm:text-5xl">
              {game.title}
            </h1>
          </Link>
          <div className="mt-2 h-[3.75rem] max-w-lg overflow-hidden sm:h-16">
            <p className="game-month-description mx-auto line-clamp-2 text-[11px] leading-relaxed text-white/75 [text-shadow:0_1px_10px_rgba(0,0,0,.9)] sm:text-sm">
              {game.description}
            </p>
            {hasMoreDescription && (
              <Link
                href={`/jogos/${game.id}`}
                className="mt-1 inline-block text-[10px] font-extrabold text-violet-300 transition hover:text-violet-200"
              >
                Ver mais
              </Link>
            )}
          </div>
        </div>
      </section>

      <Tabs.Root
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as typeof activeTab)}
      >
        <Tabs.List
          aria-label="Seções do jogo do mês"
          className="app-tabs sticky top-[calc(4rem+env(safe-area-inset-top))] z-30 mb-5 grid grid-cols-3 rounded-2xl border border-white/8 bg-[#0c0c0f]/92 p-1.5 shadow-xl backdrop-blur-xl"
        >
          <Tabs.Trigger
            value="timeline"
            className="flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1 py-2.5 text-[11px] font-extrabold text-zinc-500 outline-none transition data-[state=active]:bg-violet-500/15 data-[state=active]:text-violet-300"
          >
            <MessageCircle className="size-3.5" />
            <span className="truncate">Timeline</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="progress"
            className="flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1 py-2.5 text-[11px] font-extrabold text-zinc-500 outline-none transition data-[state=active]:bg-violet-500/15 data-[state=active]:text-violet-300"
          >
            <ListChecks className="size-3.5" />
            <span className="truncate">Progresso</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="notes"
            className="flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1 py-2.5 text-[11px] font-extrabold text-zinc-500 outline-none transition data-[state=active]:bg-violet-500/15 data-[state=active]:text-violet-300"
          >
            <NotebookPen className="size-3.5" />
            <span className="truncate">Anotações</span>
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content
          value="timeline"
          className="outline-none data-[state=active]:animate-tab-in"
        >
          <Timeline game={game} />
        </Tabs.Content>
        <Tabs.Content
          value="progress"
          className="outline-none data-[state=active]:animate-tab-in"
        >
          <ProgressList
            game={game}
            snapshotMonth={isHistorical ? selectedMonth : undefined}
          />
        </Tabs.Content>
        <Tabs.Content
          value="notes"
          className="outline-none data-[state=active]:animate-tab-in"
        >
          <NotesChat
            game={game}
            snapshotMonth={isHistorical ? selectedMonth : undefined}
          />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
