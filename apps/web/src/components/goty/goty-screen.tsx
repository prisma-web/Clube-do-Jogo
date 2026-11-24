"use client";

import { useCallback, useEffect, useRef } from "react";
import { ExternalLink, Heart, Trophy } from "lucide-react";
import type {
  GotyEventConfig,
  GotyEventStatus,
  GotyFullState,
  GotyPersonalPick,
  GotySearchGameResult,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Segmented } from "@/components/ui/segmented";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { apiFetch } from "@/lib/api-client";
import { GotyBolao } from "./goty-bolao";
import { GotyPersonal } from "./goty-personal";
import { formatGotyDay, useGotyClient, useGotyEdition } from "./use-goty";

const TABS = ["bolao", "seu-goty"] as const;
type Tab = (typeof TABS)[number];

export type GotyEventPatch = { status?: GotyEventStatus; votingClosesAt?: string | null; personalVotingOpen?: boolean };

/**
 * GOTY of a club (`/c/<slug>/goty`): the Bolão (guesses for the official The Game Awards
 * categories, scored once the winners are registered) and Seu GOTY (each member's own picks and
 * the club's wall). Only members of the club that owns the edition see it (docs/goty.md).
 */
export function GotyScreen() {
  const { club } = useClub();
  const edition = useGotyEdition();
  const base = club ? `/c/${club.slug}` : "/clubes";
  return (
    <Page width="lg" className="space-y-5">
      <PageHeader
        back={base}
        backLabel={club?.name}
        title={edition.data?.title || "GOTY"}
        subtitle={
          edition.data?.ceremony_at
            ? `The Game Awards · ${formatGotyDay(edition.data.ceremony_at)}`
            : "The Game Awards"
        }
        trailing={
          edition.data?.source_url ? (
            <a
              href={edition.data.source_url}
              target="_blank"
              rel="noreferrer"
              className="hit inline-flex items-center gap-1 text-subhead font-medium text-accent-text"
            >
              Indicados
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          ) : undefined
        }
      />
      <QueryState
        query={edition}
        skeleton={<ListSkeleton count={6} />}
        errorTitle="Não foi possível abrir o GOTY"
      >
        {(event) =>
          event ? (
            <GotyEdition event={event} />
          ) : (
            <EmptyState
              icon={<Trophy />}
              title="Este clube não tem GOTY"
              message="O Bolão e o Seu GOTY 2026 são do clube original do Clube do Jogo."
            />
          )
        }
      </QueryState>
    </Page>
  );
}

function GotyEdition({ event }: { event: GotyEventConfig }) {
  const { user, isDemo, isAdmin } = useApp();
  const goty = useGotyClient();
  const optimistic = useQuietOptimistic();
  const toast = useToast();
  const [tab, setTab] = useTabParam<Tab>("aba", TABS, "bolao");
  const userId = user!.id;
  const editionYear = event.edition_year;
  const query = useStaleQuery<GotyFullState>(
    `goty:${editionYear}`,
    () => goty.readFullState({ userId, isDemo, editionYear }),
    true,
    { staleTime: 20_000 },
  );
  const { setData, refresh } = query;
  const update = useCallback(
    (change: (state: GotyFullState) => GotyFullState) =>
      setData((current) => (current ? change(current) : (current as unknown as GotyFullState))),
    [setData],
  );

  // Empty nominee covers are filled from the club catalog in the background, once per visit.
  const coversTried = useRef(false);
  const hasMissingCovers = Boolean(
    query.data?.categories.some((category) => category.nominees.some((n) => n.game_query && !n.image_url)),
  );
  const resolveCovers = useCallback(async () => {
    let offset = 0;
    let updated = 0;
    for (let round = 0; round < 6; round += 1) {
      const response = await apiFetch("/api/goty/resolve-covers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 20, offset, editionYear }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { updated?: number; next?: number; remaining?: number; error?: string }
        | null;
      if (!response.ok || !payload) throw new Error(payload?.error || "Não foi possível buscar as capas.");
      updated += payload.updated || 0;
      offset = payload.next ?? offset;
      if (!payload.remaining) break;
    }
    if (updated) await refresh();
    return updated;
  }, [editionYear, refresh]);
  useEffect(() => {
    if (isDemo || !hasMissingCovers || coversTried.current) return;
    coversTried.current = true;
    void resolveCovers().catch(() => undefined);
  }, [hasMissingCovers, isDemo, resolveCovers]);

  const selectVote = useCallback(
    (categoryId: string, nomineeId: string) => {
      const previous = query.data?.bolaoVotes.find((v) => v.user_id === userId && v.category_id === categoryId);
      const replace = (votes: GotyFullState["bolaoVotes"], next: GotyFullState["bolaoVotes"][number] | undefined) => [
        ...votes.filter((v) => !(v.user_id === userId && v.category_id === categoryId)),
        ...(next ? [next] : []),
      ];
      const vote = { edition_year: editionYear, user_id: userId, category_id: categoryId, nominee_id: nomineeId, updated_at: new Date().toISOString() };
      void optimistic(
        () => update((state) => ({ ...state, bolaoVotes: replace(state.bolaoVotes, vote) })),
        () => update((state) => ({ ...state, bolaoVotes: replace(state.bolaoVotes, previous) })),
        () => goty.saveBolaoVote({ userId, isDemo, editionYear, categoryId, nomineeId }),
      );
    },
    [editionYear, goty, isDemo, optimistic, query.data, update, userId],
  );

  const setConfirmation = useCallback(
    async (confirm: boolean) => {
      const previous = query.data?.bolaoSubmissions.find((s) => s.user_id === userId);
      const now = new Date().toISOString();
      const replace = (list: GotyFullState["bolaoSubmissions"], next: typeof previous) => [
        ...list.filter((s) => s.user_id !== userId),
        ...(next ? [next] : []),
      ];
      const saved = await optimistic(
        () =>
          update((state) => ({
            ...state,
            bolaoSubmissions: replace(state.bolaoSubmissions, {
              edition_year: editionYear,
              user_id: userId,
              confirmed_at: confirm ? now : null,
              updated_at: now,
            }),
          })),
        () => update((state) => ({ ...state, bolaoSubmissions: replace(state.bolaoSubmissions, previous) })),
        () => goty.setBolaoConfirmation({ userId, isDemo, editionYear, confirm }),
      );
      if (saved) toast.show({ message: confirm ? "Bolão confirmado" : "Bolão reaberto para ajustes" });
      return saved;
    },
    [editionYear, goty, isDemo, optimistic, query.data, toast, update, userId],
  );

  const replacePick = useCallback(
    (categoryId: string, next: GotyPersonalPick | undefined) =>
      update((state) => ({
        ...state,
        personalPicks: [
          ...state.personalPicks.filter((p) => !(p.user_id === userId && p.category_id === categoryId)),
          ...(next ? [next] : []),
        ],
      })),
    [update, userId],
  );

  const savePick = useCallback(
    async (categoryId: string, game: GotySearchGameResult) => {
      const previous = query.data?.personalPicks.find((p) => p.user_id === userId && p.category_id === categoryId);
      const pick: GotyPersonalPick = {
        edition_year: editionYear,
        user_id: userId,
        category_id: categoryId,
        game_id: game.id,
        igdb_id: game.igdb_id ?? null,
        game_title: game.title,
        game_image_url: game.image_url,
        game_release_year: game.effective_release_year ?? game.release_year ?? editionYear,
        game_platforms: game.platforms || [],
        game_genres: game.genres || [],
        release_eligibility: game.release_eligibility,
        updated_at: new Date().toISOString(),
      };
      return optimistic(
        () => replacePick(categoryId, pick),
        () => replacePick(categoryId, previous),
        () => goty.savePersonalPick({ userId, isDemo, editionYear, categoryId, game }),
      );
    },
    [editionYear, goty, isDemo, optimistic, query.data, replacePick, userId],
  );

  const clearPick = useCallback(
    async (categoryId: string) => {
      const previous = query.data?.personalPicks.find((p) => p.user_id === userId && p.category_id === categoryId);
      if (!previous) return;
      const saved = await optimistic(
        () => replacePick(categoryId, undefined),
        () => replacePick(categoryId, previous),
        () => goty.clearPersonalPick({ userId, isDemo, editionYear, categoryId }),
      );
      if (saved)
        toast.show({
          message: `${previous.game_title} saiu do Seu GOTY`,
          undo: () =>
            void optimistic(
              () => replacePick(categoryId, previous),
              () => replacePick(categoryId, undefined),
              () =>
                goty.savePersonalPick({
                  userId,
                  isDemo,
                  editionYear,
                  categoryId,
                  game: {
                    id: previous.game_id || `title:${previous.game_title}`,
                    igdb_id: previous.igdb_id,
                    title: previous.game_title,
                    image_url: previous.game_image_url,
                    release_year: previous.game_release_year,
                    platforms: previous.game_platforms,
                    genres: previous.game_genres,
                    duration_hours: 0,
                    average_rating: null,
                    description: "",
                    release_eligibility: previous.release_eligibility,
                    effective_release_year: previous.game_release_year,
                    effective_release_date: null,
                    eligibility_label: "",
                    is_eligible_2026: previous.release_eligibility !== "ineligible",
                  },
                }),
            ),
        });
    },
    [editionYear, goty, isDemo, optimistic, query.data, replacePick, toast, userId],
  );

  const updateEvent = useCallback(
    (patch: GotyEventPatch) => {
      const previous = query.data?.event;
      if (!previous) return;
      void optimistic(
        () =>
          update((state) => ({
            ...state,
            event: {
              ...state.event,
              status: patch.status ?? state.event.status,
              voting_closes_at: patch.votingClosesAt !== undefined ? patch.votingClosesAt : state.event.voting_closes_at,
              personal_voting_open: patch.personalVotingOpen ?? state.event.personal_voting_open,
            },
          })),
        () => update((state) => ({ ...state, event: previous })),
        () => goty.updateEventSettings({ userId, isDemo, editionYear, ...patch }),
      );
    },
    [editionYear, goty, isDemo, optimistic, query.data, update, userId],
  );

  const setWinner = useCallback(
    (categoryId: string, winnerNomineeId: string | null) => {
      const previous = query.data?.categories.find((c) => c.id === categoryId);
      if (!previous) return;
      const now = new Date().toISOString();
      const write = (winner: string | null, at: string | null, by: string | null) =>
        update((state) => ({
          ...state,
          categories: state.categories.map((c) =>
            c.id === categoryId ? { ...c, winner_nominee_id: winner, winner_set_at: at, winner_set_by: by } : c,
          ),
        }));
      void optimistic(
        () => write(winnerNomineeId, winnerNomineeId ? now : null, winnerNomineeId ? userId : null),
        () => write(previous.winner_nominee_id, previous.winner_set_at, previous.winner_set_by),
        () => goty.setCategoryWinner({ userId, isDemo, editionYear, categoryId, winnerNomineeId }),
      );
    },
    [editionYear, goty, isDemo, optimistic, query.data, update, userId],
  );

  const syncCovers = useCallback(async () => {
    if (isDemo) return;
    try {
      const updated = await resolveCovers();
      toast.show({ message: updated ? `${updated} ${updated === 1 ? "capa encontrada" : "capas encontradas"}` : "Nenhuma capa nova no catálogo" });
    } catch (error) {
      toast.show({ message: error instanceof Error ? error.message : "Não foi possível buscar as capas.", tone: "error" });
    }
  }, [isDemo, resolveCovers, toast]);

  return (
    <div className="space-y-5">
      <Segmented
        label="Seção do GOTY"
        value={tab}
        onChange={setTab}
        className="flex w-full sm:w-80"
        options={[
          { value: "bolao", label: (<><Trophy aria-hidden className="size-4" />Bolão</>) },
          { value: "seu-goty", label: (<><Heart aria-hidden className="size-4" />Seu GOTY</>) },
        ]}
      />
      <QueryState query={query} skeleton={<ListSkeleton count={6} />} errorTitle="Não foi possível carregar o GOTY">
        {(state) =>
          tab === "bolao" ? (
            <GotyBolao
              state={state}
              userId={userId}
              isAdmin={isAdmin}
              onSelectVote={selectVote}
              onSetConfirmation={setConfirmation}
              onUpdateEvent={updateEvent}
              onSetWinner={setWinner}
              onSyncCovers={isDemo ? undefined : syncCovers}
            />
          ) : (
            <GotyPersonal state={state} userId={userId} onSavePick={savePick} onClearPick={clearPick} />
          )
        }
      </QueryState>
    </div>
  );
}
