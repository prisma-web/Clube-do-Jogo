"use client";

import { useGotyActions, useGotyEdition, useGotyPerson, useGotyState, useGotyWatch } from "@clube-do-jogo/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Trophy } from "lucide-react";
import {
  GOTY_MAIN_CATEGORY,
  gotyCopy,
  gotyAudiences,
  gotyAudienceView,
  hasUnresolvedGameCovers,
  withGotyPerson,
  type GotyAudience,
  type GotyEventConfig,
} from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { BackLink, Page } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useUrlDialog, useUrlParams } from "@/hooks/use-url-state";
import { GotyAudienceFilter } from "./goty-audience";
import { GotyBolao, GotyGuessSheet } from "./goty-bolao";
import { GotyHero } from "./goty-hero";
import { GotyPersonal } from "./goty-personal";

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
  const { user, isDemo } = useAppPick("user", "isDemo");
  const [tab, setTab] = useTabParam<Tab>("aba", TABS, "bolao");
  const userId = user!.id;
  const editionYear = event.edition_year;
  const query = useGotyState(editionYear);
  useGotyWatch(editionYear);
  const { selectVote, setConfirmation, savePick, clearPick, updateEvent, setWinner, syncCovers } = useGotyActions(editionYear);

  const params = useUrlParams();
  const personId = PERSON_DIALOGS.has(params.get("modal") ?? "") ? params.get("item") : null;
  const known = !personId || !query.data || query.data.profiles.some((profile) => profile.id === personId);
  const person = useGotyPerson(editionYear, personId, !known);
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
  useEffect(() => {
    if (isDemo || !hasMissingCovers || coversTried.current) return;
    coversTried.current = true;
    void syncCovers({ quiet: true });
  }, [hasMissingCovers, isDemo, syncCovers]);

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
      <TabPanel id="goty-sections" tabs={TABS} value={tab} onChange={setTab}>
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
                    onSyncCovers={isDemo ? undefined : async () => { await syncCovers(); }}
                  />
                ) : (
                  <GotyPersonal state={state} everyone={everyone!} audienceFilter={audienceFilter} userId={userId} onSavePick={savePick} onClearPick={async (categoryId) => { await clearPick(categoryId); }} />
                )}
                <GotyGuessSheet state={state} userId={userId} onSelectVote={selectVote} />
              </>
            )}
          </QueryState>
        )}
      </TabPanel>
    </div>
  );
}
