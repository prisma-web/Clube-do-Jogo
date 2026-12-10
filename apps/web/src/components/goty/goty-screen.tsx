"use client";

import { queryKeys } from "@clube-do-jogo/data";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Trophy } from "lucide-react";
import {
  applyEventPatch,
  createBolaoSubmission,
  createBolaoVote,
  createPersonalPick,
  gameFromPersonalPick,
  GOTY_MAIN_CATEGORY,
  gotyAudiences,
  gotyAudienceView,
  hasUnresolvedGameCovers,
  resolveCoversInBatches,
  setBolaoSubmission,
  setBolaoVote,
  setCategoryWinner,
  setPersonalPick,
  withGotyPerson,
  type GotyAudience,
  type GotyEventConfig,
  type GotyEventPatch,
  type GotyFullState,
  type GotyPersonalPick,
  type GotyPersonAnswers,
  type GotySearchGameResult,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { BackLink, Page } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog, useUrlParams } from "@/hooks/use-url-state";
import { apiFetch } from "@/lib/api-client";
import { GotyAudienceFilter } from "./goty-audience";
import { GotyBolao, GotyGuessSheet } from "./goty-bolao";
import { GotyHero } from "./goty-hero";
import { GotyPersonal } from "./goty-personal";
import { useGotyClient, useGotyEdition } from "./use-goty";

const TABS = ["bolao", "seu-goty"] as const;
type Tab = (typeof TABS)[number];

const PERSON_DIALOGS = new Set(["palpites", "goty-membro"]);

export function GotyScreen() {
  const edition = useGotyEdition();
  return (
    <Page width="lg" className="space-y-4">
      <BackLink fallbackHref="/inicio" />
      <QueryState
        query={edition}
        skeleton={<Skeleton className="h-[27rem] rounded-[calc(var(--r-card)+6px)]" />}
        errorTitle="Não foi possível abrir o GOTY"
      >
        {(event) => <GotyEdition event={event} />}
      </QueryState>
    </Page>
  );
}

function GotyEdition({ event }: { event: GotyEventConfig }) {
  const { user, isDemo } = useApp();
  const goty = useGotyClient();
  const optimistic = useQuietOptimistic();
  const toast = useToast();
  const [tab, setTab] = useTabParam<Tab>("aba", TABS, "bolao");
  const userId = user!.id;
  const editionYear = event.edition_year;
  const query = useStaleQuery<GotyFullState>(
    queryKeys.goty(editionYear),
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

  useEffect(() => {
    if (isDemo) return;
    let timer: number | undefined;
    const unwatch = goty.watchEdition(editionYear, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refresh(), 500);
    });
    return () => {
      window.clearTimeout(timer);
      unwatch();
    };
  }, [editionYear, goty, isDemo, refresh]);

  const params = useUrlParams();
  const personId = PERSON_DIALOGS.has(params.get("modal") ?? "") ? params.get("item") : null;
  const known = !personId || !query.data || query.data.profiles.some((profile) => profile.id === personId);
  const person = useStaleQuery<GotyPersonAnswers | null>(
    queryKeys.gotyPerson(editionYear, personId),
    () => goty.readPerson(personId!, { isDemo, editionYear }),
    !known,
  );
  const guest = known ? null : person.data;
  const everyone = useMemo(() => query.data && withGotyPerson(query.data, guest), [guest, query.data]);

  const [picked, setPicked] = useState<GotyAudience | null>(null);
  const audiences = useMemo(() => (query.data ? gotyAudiences(query.data.circle) : []), [query.data]);
  const audience = picked && audiences.includes(picked) ? picked : audiences[0] ?? "clubs";
  const view = useMemo(() => query.data && gotyAudienceView(query.data, audience, userId), [audience, query.data, userId]);
  const shown = { ...query, data: view };
  const audienceFilter = <GotyAudienceFilter audiences={audiences} value={audience} onChange={setPicked} />;

  const coversTried = useRef(false);
  const hasMissingCovers = Boolean(query.data && hasUnresolvedGameCovers(query.data.categories));
  const resolveCovers = useCallback(async () => {
    const updated = await resolveCoversInBatches({
      requestBatch: async (offset) => {
        const response = await apiFetch("/api/goty/resolve-covers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ limit: 20, offset, editionYear }),
        });
        const payload = (await response.json().catch(() => null)) as
          | { updated?: number; next?: number; remaining?: number; error?: string }
          | null;
        if (!response.ok || !payload) throw new Error(payload?.error || "Não foi possível buscar as capas.");
        return payload;
      },
    });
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
      const vote = createBolaoVote({ editionYear, userId, categoryId, nomineeId });
      void optimistic(
        () => update((state) => setBolaoVote(state, userId, categoryId, vote)),
        () => update((state) => setBolaoVote(state, userId, categoryId, previous)),
        () => goty.saveBolaoVote({ userId, isDemo, editionYear, categoryId, nomineeId }),
      );
    },
    [editionYear, goty, isDemo, optimistic, query.data, update, userId],
  );

  const setConfirmation = useCallback(
    async (confirm: boolean) => {
      const previous = query.data?.bolaoSubmissions.find((s) => s.user_id === userId);
      const submission = createBolaoSubmission({ editionYear, userId, confirm });
      const saved = await optimistic(
        () => update((state) => setBolaoSubmission(state, userId, submission)),
        () => update((state) => setBolaoSubmission(state, userId, previous)),
        () => goty.setBolaoConfirmation({ userId, isDemo, editionYear, confirm }),
      );
      if (saved) toast.show({ message: confirm ? "Palpites confirmados" : "Palpites reabertos para ajustes" });
      return saved;
    },
    [editionYear, goty, isDemo, optimistic, query.data, toast, update, userId],
  );

  const replacePick = useCallback(
    (categoryId: string, next: GotyPersonalPick | undefined) =>
      update((state) => setPersonalPick(state, userId, categoryId, next)),
    [update, userId],
  );

  const savePick = useCallback(
    async (categoryId: string, game: GotySearchGameResult) => {
      const previous = query.data?.personalPicks.find((p) => p.user_id === userId && p.category_id === categoryId);
      const pick = createPersonalPick({ editionYear, userId, categoryId, game });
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
                  game: gameFromPersonalPick(previous),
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
          update((state) => applyEventPatch(state, patch)),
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
      const write = (nomineeId: string | null, setAt: string | null, setBy: string | null) =>
        update((state) => setCategoryWinner(state, categoryId, { nomineeId, setAt, setBy }));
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

  const guess = useUrlDialog("palpite");
  const openCategory = useCallback(
    (slug: string) => {
      if (tab !== "bolao") setTab("bolao");
      guess.show({ item: slug });
    },
    [guess, setTab, tab],
  );

  return (
    <div className="space-y-5">
      <GotyHero event={query.data?.event ?? event} state={view} userId={userId} onOpenMain={() => openCategory(GOTY_MAIN_CATEGORY)} />
      <TabBar
        id="goty-sections"
        label="Seção do GOTY"
        value={tab}
        onChange={setTab}
        className="flex w-full sm:w-80"
        options={[
          { value: "bolao", label: (<><Trophy aria-hidden className="size-4" />Bolão</>) },
          { value: "seu-goty", label: (<><Heart aria-hidden className="size-4" />Seu GOTY</>) },
        ]}
      />
      <TabPanel id="goty-sections" tabs={TABS} value={tab}>
      <QueryState query={shown} skeleton={<ListSkeleton count={6} />} errorTitle="Não foi possível carregar o GOTY">
        {(state) => (
          <>
            {tab === "bolao" ? (
              <GotyBolao
                state={state}
                userId={userId}
                everyone={everyone!}
                audienceFilter={audienceFilter}
                onOpenCategory={openCategory}
                onSetConfirmation={setConfirmation}
                onUpdateEvent={updateEvent}
                onSetWinner={setWinner}
                onSyncCovers={isDemo ? undefined : syncCovers}
              />
            ) : (
              <GotyPersonal state={state} everyone={everyone!} audienceFilter={audienceFilter} userId={userId} onSavePick={savePick} onClearPick={clearPick} />
            )}
            <GotyGuessSheet state={state} userId={userId} onSelectVote={selectVote} />
          </>
        )}
      </QueryState>
      </TabPanel>
    </div>
  );
}
