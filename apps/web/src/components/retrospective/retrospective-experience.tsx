'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppRouter } from '@/hooks/use-app-router';
import { CalendarClock, Compass, Globe, IdCard, Pause, Play, SkipBack, SkipForward, TriangleAlert, UserRound, X } from 'lucide-react';
import {
  getRetrospectiveAvailability,
  retrospectiveScopeLabels,
  type RetrospectiveYearData,
  resolveRetrospectiveComparison,
  type RetrospectiveView,
  parseRetrospectiveView,
  retrospectiveViewParams,
  RETROSPECTIVE_VIEWS,
  RETROSPECTIVE_JOURNEY_STEP_MS,
  RETROSPECTIVE_ONBOARDING_SEEN_KEY,
  resolveRetrospectivePersonalId,
  retrospectiveCopy,
  retrospectiveSubtitle,
} from '@clube-do-jogo/domain';
import { useApp } from '@/components/app-provider';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page';
import { Segmented, TabBar } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { TabPanel } from '@/components/ui/tab-swipe';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { replaceUrlParams, useUrlQuery } from '@/hooks/use-url-state';
import { RetrospectiveDetailPanel } from './retrospective-detail-panel';
import { KpiStrip } from './retrospective-kpis';
import { RetrospectiveMap } from './retrospective-map';
import { RetrospectiveOnboarding } from './retrospective-onboarding';
import { RetrospectivePassport } from './retrospective-passport';
import { revealElement } from '@/lib/scroll-restoration';
import { queryKeys } from '@clube-do-jogo/data';

const viewTabs: Array<{ view: RetrospectiveView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { view: 'club', label: retrospectiveScopeLabels.club, icon: Globe },
  { view: 'personal', label: retrospectiveScopeLabels.personal, icon: UserRound },
  { view: 'card', label: retrospectiveCopy.cardTab, icon: IdCard },
];

function JourneyControls({ index, total, playing, onPrevious, onToggle, onNext, onStop }: { index: number; total: number; playing: boolean; onPrevious: () => void; onToggle: () => void; onNext: () => void; onStop: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <span className="tabular min-w-0 flex-1 truncate text-subhead text-label-2">{retrospectiveCopy.journeyCounter(index, total)}</span>
      <IconButton variant="plain" label={retrospectiveCopy.journeyPrevious} onClick={onPrevious} disabled={index <= 0}><SkipBack /></IconButton>
      <IconButton variant="plain" label={playing ? retrospectiveCopy.journeyPause : retrospectiveCopy.journeyResume} onClick={onToggle}>{playing ? <Pause /> : <Play />}</IconButton>
      <IconButton variant="plain" label={retrospectiveCopy.journeyNext} onClick={onNext} disabled={index >= total - 1}><SkipForward /></IconButton>
      <IconButton variant="plain" label={retrospectiveCopy.journeyStop} onClick={onStop}><X /></IconButton>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="mx-auto max-w-6xl space-y-5" aria-label={retrospectiveCopy.loading}>
      <Skeleton className="h-24 w-full rounded-card" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-14" />)}</div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Skeleton className="h-[26rem] w-full rounded-card" />
        <Skeleton className="h-[26rem] w-full rounded-card" />
      </div>
    </div>
  );
}

function ViewTabs({ view, onChange }: { view: RetrospectiveView; onChange: (view: RetrospectiveView) => void }) {
  return (
    <TabBar
      id="retrospective-modes"
      label={retrospectiveCopy.modesLabel}
      value={view}
      onChange={onChange}
      className="flex w-full"
      options={viewTabs.map(({ view: tab, label, icon: Icon }) => ({
        value: tab,
        label: (
          <>
            <Icon className="size-4" />
            {label}
          </>
        ),
      }))}
    />
  );
}

export function RetrospectiveExperience({ initialYear }: { initialYear: number }) {
  const { user, authLoading, isDemo, dataClient, notify } = useApp();
  const [scale] = useRatingScale();
  const router = useAppRouter();
  const [params, setParams] = useUrlQuery();
  const year = initialYear;
  const availability = getRetrospectiveAvailability();
  const userId = user?.id ?? null;
  const query = useStaleQuery<RetrospectiveYearData>(
    queryKeys.retrospective(year, userId, isDemo),
    () => dataClient.retrospective.readYear({ userId, year, isDemo }),
    availability.active && !authLoading && userId !== null,
    { staleTime: 120_000 },
  );
  const [onboardingSeen, markOnboardingSeen] = useStoredFlag(RETROSPECTIVE_ONBOARDING_SEEN_KEY, true);
  const [helpOpen, setHelpOpen] = useState(false);
  const data = query.data;
  const [journeyActive, setJourneyActive] = useState(false);
  const [journeyPlaying, setJourneyPlaying] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const selectedMonth = params.get('ciclo');
  const view = parseRetrospectiveView(params.get('modo'));
  const memberParam = params.get('membro');
  const compareParam = params.get('comparar');
  const personalId = data ? resolveRetrospectivePersonalId(data, memberParam, userId) : null;
  const personal = data && personalId ? data.personalByUserId[personalId] ?? null : null;
  const comparison = useMemo(() => (data && view === 'personal' ? resolveRetrospectiveComparison(data, personal, compareParam) : { kind: 'none' as const }), [compareParam, data, personal, view]);
  const stages = useMemo(() => data?.stages ?? [], [data]);
  const selectedIndex = stages.findIndex(stage => stage.month === selectedMonth);
  const selectedStage = selectedIndex >= 0 ? stages[selectedIndex] : null;
  const scope = view === 'personal' ? 'personal' : 'club';

  const revealPanel = useCallback(() => {
    if (!window.matchMedia('(max-width: 1279px)').matches) return;
    window.requestAnimationFrame(() => revealElement(panelRef.current));
  }, []);

  const selectStage = useCallback((month: string | null) => {
    replaceUrlParams({ ciclo: month });
    if (month) revealPanel();
  }, [revealPanel]);

  const pickFromMap = useCallback((month: string) => {
    setJourneyPlaying(false);
    selectStage(month === selectedMonth ? null : month);
  }, [selectStage, selectedMonth, setJourneyPlaying]);

  useEffect(() => {
    if (!journeyActive || !journeyPlaying || selectedIndex < 0) return;
    const timer = window.setTimeout(() => {
      const next = stages[selectedIndex + 1];
      if (next) selectStage(next.month);
      else setJourneyPlaying(false);
    }, RETROSPECTIVE_JOURNEY_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [journeyActive, journeyPlaying, selectStage, selectedIndex, stages]);

  function startJourney() {
    if (!stages.length) return;
    setJourneyActive(true);
    setJourneyPlaying(true);
    selectStage(stages[0].month);
  }

  function stopJourney() {
    setJourneyActive(false);
    setJourneyPlaying(false);
  }

  function stepJourney(offset: number) {
    const next = stages[Math.max(0, Math.min(stages.length - 1, selectedIndex + offset))];
    if (next) selectStage(next.month);
  }

  function selectFromPanel(month: string | null) {
    if (!month) stopJourney();
    selectStage(month);
  }

  function changeView(next: RetrospectiveView) {
    if (next === view) return;
    stopJourney();
    setParams({ modo: next === 'club' ? null : retrospectiveViewParams[next] });
  }

  function selectMember(id: string) {
    setParams({ membro: id === userId ? null : id, comparar: compareParam === id ? null : compareParam });
  }

  function openMember(id: string) {
    stopJourney();
    setParams({ modo: retrospectiveViewParams.personal, membro: id === userId ? null : id, comparar: compareParam === id ? null : compareParam });
  }

  function selectCompare(param: string | null) {
    setParams({ comparar: param });
  }

  function closeOnboarding() {
    setHelpOpen(false);
    markOnboardingSeen();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify(retrospectiveCopy.linkCopied);
    } catch {
      notify(retrospectiveCopy.linkCopyFailed);
    }
  }

  function changeYear(next: number) {
    if (next === year) return;
    router.push(`${window.location.pathname.replace(/\/retrospectiva(?:\/\d{4})?$/, '')}/retrospectiva/${next}${window.location.search}`);
  }

  if (!availability.active) {
    return <EmptyState icon={<CalendarClock />} title={retrospectiveCopy.closedTitle(availability.year)} message={retrospectiveCopy.closedMessage(availability)} />;
  }
  if (authLoading || query.isInitialLoading || (!data && !query.error)) return <LoadingState />;
  if (!data) {
    return <EmptyState icon={<TriangleAlert />} title={retrospectiveCopy.errorTitle} message={query.error?.message || retrospectiveCopy.errorFallback} action={<Button variant="tinted" onClick={() => void query.refresh()}>{retrospectiveCopy.tryAgain}</Button>} />;
  }

  const subtitle = retrospectiveSubtitle(view, personal);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <RetrospectiveOnboarding open={helpOpen || !onboardingSeen} onClose={closeOnboarding} />
      <PageHeader title={retrospectiveCopy.title(data.year)} subtitle={subtitle} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex gap-2">
          <Button variant="gray" size="sm" onClick={() => setHelpOpen(true)}>{retrospectiveCopy.help}</Button>
          <Button variant="gray" size="sm" onClick={() => void copyLink()}>{retrospectiveCopy.copyLink}</Button>
        </div>
        {data.availableYears.length > 1 && (
          <Segmented
            label={retrospectiveCopy.yearLabel}
            size="sm"
            value={String(data.year)}
            onChange={option => changeYear(Number(option))}
            options={data.availableYears.map(option => ({ value: String(option), label: option }))}
          />
        )}
        <span className="text-footnote text-label-2">{data.isPartialYear ? retrospectiveCopy.partialYear : ''}{retrospectiveCopy.availableUntil(availability)}</span>
      </div>
      <ViewTabs view={view} onChange={changeView} />

      {!stages.length ? (
        <EmptyState icon={<Compass />} title={retrospectiveCopy.emptyTitle(data.year)} message={retrospectiveCopy.emptyMessage} />
      ) : (
        <TabPanel id="retrospective-modes" tabs={RETROSPECTIVE_VIEWS} value={view} className="space-y-5">
          {(shown) => (
            <>
              <KpiStrip data={data} personal={personal} view={shown} scale={scale} onSelectStage={selectStage} />
              {shown === 'card' ? (
                <RetrospectivePassport data={data} personal={personal} scale={scale} onSelectMember={selectMember} />
              ) : (
                <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
                  <section className="card min-w-0 p-4 sm:p-6">
                    <div className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-3">
                      {journeyActive ? (
                        <div className="min-w-0 flex-1"><JourneyControls index={Math.max(0, selectedIndex)} total={stages.length} playing={journeyPlaying} onPrevious={() => stepJourney(-1)} onToggle={() => setJourneyPlaying(playing => !playing)} onNext={() => stepJourney(1)} onStop={stopJourney} /></div>
                      ) : (
                        <>
                          <h2 className="text-headline text-label">{retrospectiveCopy.cyclesOnMap(stages.length)}</h2>
                          <Button variant="tinted" size="sm" onClick={startJourney}><Play aria-hidden />{retrospectiveCopy.startJourney}</Button>
                        </>
                      )}
                    </div>
                    <RetrospectiveMap stages={stages} scope={scope} personal={personal} comparison={comparison} selectedMonth={selectedStage?.month ?? null} scale={scale} onSelect={pickFromMap} />
                  </section>
                  <div ref={shown === view ? panelRef : undefined} className="min-w-0 scroll-mt-4 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto xl:pr-1">
                    <RetrospectiveDetailPanel data={data} stage={selectedStage} scope={scope} personal={personal} comparison={comparison} scale={scale} onSelectStage={selectFromPanel} onSelectMember={selectMember} onOpenMember={openMember} onSelectCompare={selectCompare} />
                  </div>
                </div>
              )}
            </>
          )}
        </TabPanel>
      )}
    </div>
  );
}
