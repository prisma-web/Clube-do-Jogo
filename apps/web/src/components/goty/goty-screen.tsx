"use client";

import { queryKeys } from "@clube-do-jogo/data";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Trophy } from "lucide-react";
import {
  applyEventPatch,
  createBolaoSubmission,
  createBolaoVote,
  createLatestWrites,
  createPersonalPick,
  gameFromPersonalPick,
  GOTY_MAIN_CATEGORY,
  gotyCopy,
  gotyAudiences,
  gotyAudienceView,
  hasUnresolvedGameCovers,
  setBolaoSubmission,
  setBolaoVote,
  setCategoryWinner,
  setPersonalPick,
  withGotyPerson,
  type GotyAudience,
  type GotyBolaoSubmission,
  type GotyBolaoVote,
  type GotyEventConfig,
  type GotyEventPatch,
  type GotyFullState,
  type GotyPersonalPick,
  type GotyPersonAnswers,
  type GotySearchGameResult,
  type GotyWinnerChange,
  type LatestWrite,
  GOTY_EVENT_FIELDS,
  gotyEventValue,
  gotyWinnerChangeOf,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { BackLink, Page } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog, useUrlParams } from "@/hooks/use-url-state";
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
        errorTitle={gotyCopy.openError}
      >
        {(event) => <GotyEdition event={event} />}
      </QueryState>
    </Page>
  );
}

function GotyEdition({ event }: { event: GotyEventConfig }) {
  const { user, isDemo, showError } = useApp();
  const goty = useGotyClient();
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
    const updated = await goty.resolveCovers(editionYear);
    if (updated) await refresh();
    return updated;
  }, [editionYear, goty, refresh]);
  useEffect(() => {
    if (isDemo || !hasMissingCovers || coversTried.current) return;
    coversTried.current = true;
    void resolveCovers().catch(() => undefined);
  }, [hasMissingCovers, isDemo, resolveCovers]);

  const writes = useMemo(() => createLatestWrites(), []);
  const write = useCallback(
    <V,>(id: string, input: Omit<LatestWrite<V>, "onError" | "onRolledBack">) =>
      writes.write(id, {
        ...input,
        onError: showError,
        onRolledBack: () => void refresh(),
      }),
    [refresh, showError, writes],
  );
  const read = query.getData;

  const selectVote = useCallback(
    (categoryId: string, nomineeId: string) => {
      const mine = () => read()?.bolaoVotes.find((v) => v.user_id === userId && v.category_id === categoryId);
      if (mine()?.nominee_id === nomineeId) return;
      void write<GotyBolaoVote | undefined>(`vote:${categoryId}`, {
        value: createBolaoVote({ editionYear, userId, categoryId, nomineeId }),
        current: mine,
        show: (vote) => update((state) => setBolaoVote(state, userId, categoryId, vote)),
        send: () => goty.saveBolaoVote({ userId, isDemo, editionYear, categoryId, nomineeId }),
      });
    },
    [editionYear, goty, isDemo, read, update, userId, write],
  );

  const setConfirmation = useCallback(
    async (confirm: boolean) => {
      const mine = () => read()?.bolaoSubmissions.find((s) => s.user_id === userId);
      if (Boolean(mine()?.confirmed_at) === confirm) return true;
      return write<GotyBolaoSubmission | undefined>("confirmation", {
        value: createBolaoSubmission({ editionYear, userId, confirm }),
        current: mine,
        show: (submission) => update((state) => setBolaoSubmission(state, userId, submission)),
        send: () => goty.setBolaoConfirmation({ userId, isDemo, editionYear, confirm }),
        onSaved: () => toast.show({ message: confirm ? gotyCopy.confirmedToast : gotyCopy.reopenedToast }),
      });
    },
    [editionYear, goty, isDemo, read, toast, update, userId, write],
  );

  const pickOf = useCallback(
    (categoryId: string) => read()?.personalPicks.find((p) => p.user_id === userId && p.category_id === categoryId),
    [read, userId],
  );
  const writePick = useCallback(
    (categoryId: string, value: GotyPersonalPick | undefined, send: () => PromiseLike<unknown>, onSaved?: () => void) =>
      write<GotyPersonalPick | undefined>(`pick:${categoryId}`, {
        value,
        current: () => pickOf(categoryId),
        show: (next) => update((state) => setPersonalPick(state, userId, categoryId, next)),
        send,
        onSaved,
      }),
    [pickOf, update, userId, write],
  );

  const savePick = useCallback(
    (categoryId: string, game: GotySearchGameResult) =>
      writePick(categoryId, createPersonalPick({ editionYear, userId, categoryId, game }), () =>
        goty.savePersonalPick({ userId, isDemo, editionYear, categoryId, game }),
      ),
    [editionYear, goty, isDemo, userId, writePick],
  );

  const clearPick = useCallback(
    async (categoryId: string) => {
      const previous = pickOf(categoryId);
      if (!previous) return;
      await writePick(
        categoryId,
        undefined,
        () => goty.clearPersonalPick({ userId, isDemo, editionYear, categoryId }),
        () =>
          toast.show({
            message: gotyCopy.pickRemoved(previous.game_title),
            undo: () => {
              if (writes.pending(`pick:${categoryId}`) || pickOf(categoryId)) return;
              void writePick(categoryId, previous, () =>
                goty.savePersonalPick({ userId, isDemo, editionYear, categoryId, game: gameFromPersonalPick(previous) }),
              );
            },
          }),
      );
    },
    [editionYear, goty, isDemo, pickOf, toast, userId, writePick, writes],
  );

  const updateEvent = useCallback(
    (patch: GotyEventPatch) => {
      for (const field of GOTY_EVENT_FIELDS) {
        if (patch[field] === undefined) continue;
        void write(`event:${field}`, {
          value: patch[field],
          current: () => gotyEventValue(read()?.event, field),
          show: (value) => update((state) => applyEventPatch(state, { [field]: value })),
          send: () => goty.updateEventSettings({ userId, isDemo, editionYear, [field]: patch[field] }),
        });
      }
    },
    [editionYear, goty, isDemo, read, update, userId, write],
  );

  const setWinner = useCallback(
    (categoryId: string, winnerNomineeId: string | null) => {
      const category = () => read()?.categories.find((c) => c.id === categoryId);
      const before = category();
      if (!before || (before.winner_nominee_id ?? null) === winnerNomineeId) return;
      const now = new Date().toISOString();
      void write<GotyWinnerChange>(`winner:${categoryId}`, {
        value: { nomineeId: winnerNomineeId, setAt: winnerNomineeId ? now : null, setBy: winnerNomineeId ? userId : null },
        current: () => gotyWinnerChangeOf(category()),
        show: (value) => update((state) => setCategoryWinner(state, categoryId, value)),
        send: () => goty.setCategoryWinner({ userId, isDemo, editionYear, categoryId, winnerNomineeId }),
      });
    },
    [editionYear, goty, isDemo, read, update, userId, write],
  );

  const syncCovers = useCallback(async () => {
    if (isDemo) return;
    try {
      const updated = await resolveCovers();
      toast.show({ message: updated ? gotyCopy.coversFound(updated) : gotyCopy.noNewCovers });
    } catch (error) {
      toast.show({ message: error instanceof Error ? error.message : gotyCopy.coversError, tone: "error" });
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
        label={gotyCopy.sectionsLabel}
        value={tab}
        onChange={setTab}
        className="flex w-full sm:w-80"
        options={[
          { value: "bolao", label: (<><Trophy aria-hidden className="size-4" />{gotyCopy.tabBolao}</>) },
          { value: "seu-goty", label: (<><Heart aria-hidden className="size-4" />{gotyCopy.tabPersonal}</>) },
        ]}
      />
      <TabPanel id="goty-sections" tabs={TABS} value={tab}>
        {(section) => (
          <QueryState query={shown} skeleton={<ListSkeleton count={6} />} errorTitle={gotyCopy.loadError}>
            {(state) => (
              <>
                {section === "bolao" ? (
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
                {section === tab && <GotyGuessSheet state={state} userId={userId} onSelectVote={selectVote} />}
              </>
            )}
          </QueryState>
        )}
      </TabPanel>
    </div>
  );
}
