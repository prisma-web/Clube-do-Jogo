'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Clock3,
  Compass,
  Footprints,
  Gamepad2,
  Globe,
  IdCard,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Star,
  TriangleAlert,
  UserRound,
  Vote,
  X,
} from 'lucide-react';
import {
  retrospectiveScopeLabels,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { useApp } from '@/components/app-provider';
import { Skeleton } from '@/components/ui/skeleton';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useUrlQuery } from '@/hooks/use-url-state';
import { cn } from '@/lib/utils';
import { RetrospectiveDetailPanel } from './retrospective-detail-panel';
import { RetrospectiveMap } from './retrospective-map';
import { RetrospectivePassport } from './retrospective-passport';
import { formatCount, formatRating, memberName, type RetrospectiveView } from './retrospective-shared';

const JOURNEY_STEP_MS = 4_500;

const viewParams: Record<RetrospectiveView, string> = {
  club: 'clube',
  personal: 'pessoal',
  card: 'cartao',
};

const viewTabs: Array<{ view: RetrospectiveView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { view: 'club', label: retrospectiveScopeLabels.club, icon: Globe },
  { view: 'personal', label: retrospectiveScopeLabels.personal, icon: UserRound },
  { view: 'card', label: 'Cartão', icon: IdCard },
];

function viewFromParam(value: string | null): RetrospectiveView {
  if (value === viewParams.personal) return 'personal';
  if (value === viewParams.card || value === 'card') return 'card';
  return 'club';
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function Kpi({ icon: Icon, label, value, tone = 'text-violet-300' }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; tone?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/8 bg-white/[0.025] px-3 py-2.5">
      <Icon className={cn('size-4 shrink-0', tone)} />
      <span className="min-w-0">
        <strong className="block truncate text-base font-black tabular-nums text-zinc-100">{value}</strong>
        <span className="block truncate text-[9px] font-black uppercase tracking-wider text-zinc-500">{label}</span>
      </span>
    </div>
  );
}

function KpiStrip({ data, personal, view, scale }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary | null; view: RetrospectiveView; scale: RatingScale }) {
  if (view === 'personal' && personal) {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi icon={CheckCircle2} tone="text-emerald-400" label="Finalizados" value={`${personal.finishedCount}/${personal.totalCycles}`} />
        <Kpi icon={Gamepad2} tone="text-amber-400" label="Começados" value={formatCount(personal.startedCount)} />
        <Kpi icon={Clock3} tone="text-sky-400" label="Horas estimadas" value={`${formatCount(personal.estimatedHours)} h`} />
        <Kpi icon={Star} label="Nota média" value={personal.averageRating === null ? '–' : formatRating(personal.averageRating, scale)} />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Kpi icon={Compass} label="Ciclos" value={formatCount(data.stages.length)} />
      <Kpi icon={CheckCircle2} tone="text-emerald-400" label="Zeradas" value={formatCount(data.totalFinishes)} />
      <Kpi icon={MessageCircle} tone="text-sky-400" label="Comentários" value={formatCount(data.totalComments)} />
      <Kpi icon={Vote} tone="text-amber-400" label="Votos" value={formatCount(data.totalVotes)} />
    </div>
  );
}

function JourneyControls({ index, total, playing, onPrevious, onToggle, onNext, onStop }: { index: number; total: number; playing: boolean; onPrevious: () => void; onToggle: () => void; onNext: () => void; onStop: () => void }) {
  const button = 'grid size-10 place-items-center rounded-xl border border-white/8 bg-black/20 text-zinc-300 transition hover:text-white disabled:opacity-35';
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-violet-400/25 bg-violet-500/10 p-1.5 pl-3">
      <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-violet-100">Ciclo {index + 1} de {total}</span>
      <button type="button" aria-label="Ciclo anterior" onClick={onPrevious} disabled={index <= 0} className={button}><SkipBack className="size-4" /></button>
      <button type="button" aria-label={playing ? 'Pausar percurso' : 'Continuar percurso'} onClick={onToggle} className={button}>{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
      <button type="button" aria-label="Próximo ciclo" onClick={onNext} disabled={index >= total - 1} className={button}><SkipForward className="size-4" /></button>
      <button type="button" aria-label="Encerrar percurso" onClick={onStop} className={button}><X className="size-4" /></button>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="mx-auto max-w-6xl space-y-5" aria-label="Carregando retrospectiva">
      <Skeleton className="h-24 w-full rounded-3xl" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-14" />)}</div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Skeleton className="h-[26rem] w-full rounded-3xl" />
        <Skeleton className="h-[26rem] w-full rounded-3xl" />
      </div>
    </div>
  );
}

function MessageState({ icon: Icon, title, text, action }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto grid min-h-[50dvh] max-w-md place-items-center text-center">
      <div>
        <Icon className="mx-auto size-9 text-zinc-600" />
        <h1 className="mt-3 text-lg font-black">{title}</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">{text}</p>
        {action}
      </div>
    </div>
  );
}

export function RetrospectiveExperience({ initialYear }: { initialYear: number }) {
  const { user, isDemo, dataClient } = useApp();
  const [scale] = useRatingScale();
  const router = useRouter();
  const [params, setParams] = useUrlQuery();
  const year = initialYear;
  const query = useStaleQuery<RetrospectiveYearData>(
    `retrospective:${year}:${user?.id}:${isDemo}`,
    () => dataClient.retrospective.readYear({ userId: user!.id, year, isDemo }),
    Boolean(user),
    { staleTime: 120_000 },
  );
  const data = query.data;
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [journeyActive, setJourneyActive] = useState(false);
  const [journeyPlaying, setJourneyPlaying] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const view = viewFromParam(params.get('modo'));
  const memberParam = params.get('membro');
  const compareParam = params.get('comparar');
  const personalId = data
    ? memberParam && data.personalByUserId[memberParam]
      ? memberParam
      : user && data.personalByUserId[user.id] ? user.id : data.members[0]?.id ?? null
    : null;
  const personal = data && personalId ? data.personalByUserId[personalId] ?? null : null;
  const compare = data && compareParam && compareParam !== personalId ? data.personalByUserId[compareParam] ?? null : null;
  const stages = useMemo(() => data?.stages ?? [], [data]);
  const selectedIndex = stages.findIndex(stage => stage.month === selectedMonth);
  const selectedStage = selectedIndex >= 0 ? stages[selectedIndex] : null;
  const scope = view === 'personal' ? 'personal' : 'club';

  const revealPanel = useCallback(() => {
    if (!window.matchMedia('(max-width: 1279px)').matches) return;
    window.requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }));
  }, []);

  const selectStage = useCallback((month: string | null) => {
    setSelectedMonth(month);
    if (month) revealPanel();
  }, [revealPanel]);

  const pickFromMap = useCallback((month: string) => {
    setJourneyPlaying(false);
    selectStage(month === selectedMonth ? null : month);
  }, [selectStage, selectedMonth]);

  useEffect(() => {
    if (!journeyActive || !journeyPlaying || selectedIndex < 0) return;
    const timer = window.setTimeout(() => {
      const next = stages[selectedIndex + 1];
      if (next) selectStage(next.month);
      else setJourneyPlaying(false);
    }, JOURNEY_STEP_MS);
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
    setParams({ modo: next === 'club' ? null : viewParams[next] });
  }

  function selectMember(id: string) {
    setParams({ membro: id === user?.id ? null : id, comparar: compareParam === id ? null : compareParam });
  }

  function selectCompare(id: string | null) {
    setParams({ comparar: id });
  }

  function changeYear(next: number) {
    if (next === year) return;
    router.push(`/retrospectiva/${next}${window.location.search}`);
  }

  if (query.isInitialLoading || (!data && !query.error)) return <LoadingState />;
  if (!data) {
    return <MessageState icon={TriangleAlert} title="Não foi possível abrir a retrospectiva" text={query.error?.message || 'Tente novamente em instantes.'} action={<button type="button" onClick={() => void query.refresh()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-extrabold"><RotateCcw className="size-4" />Tentar de novo</button>} />;
  }

  const subtitle = view === 'personal' && personal
    ? personal.isSelf ? 'Sua jornada pelos ciclos do clube' : `A jornada de ${memberName(personal.profile)} pelos ciclos do clube`
    : view === 'card' ? 'Um cartão do seu ano para guardar ou compartilhar' : 'A jornada do clube, ciclo a ciclo';

  return (
    <div className="mx-auto max-w-6xl animate-fade-in space-y-5">
      <header className="relative overflow-hidden rounded-[28px] border border-white/8 bg-white/[0.025] p-5 sm:p-6">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-violet-500/10 to-transparent" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-violet-300">
              Retrospectiva
              {data.isPartialYear && <span className="rounded-full border border-violet-400/25 px-2 py-0.5 text-[9px] tracking-wider text-violet-200">Ano em andamento</span>}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Mapa-Múndi {data.year}</h1>
            <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>
          </div>
          {data.availableYears.length > 1 && (
            <div role="radiogroup" aria-label="Ano" className="flex flex-wrap gap-1.5">
              {data.availableYears.map(option => (
                <button key={option} type="button" role="radio" aria-checked={option === data.year} onClick={() => changeYear(option)} className={cn('h-9 rounded-xl px-3 text-xs font-black tabular-nums transition', option === data.year ? 'bg-violet-500/15 text-violet-200' : 'text-zinc-500 hover:text-zinc-200')}>{option}</button>
              ))}
            </div>
          )}
        </div>
        <div role="tablist" aria-label="Modo da retrospectiva" className="app-tabs relative mt-5 grid grid-cols-3 rounded-2xl border border-white/8 bg-black/20 p-1">
          {viewTabs.map(({ view: tab, label, icon: Icon }) => (
            <button key={tab} type="button" role="tab" aria-selected={view === tab} onClick={() => changeView(tab)} className={cn('inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold outline-none transition focus-visible:ring-2 focus-visible:ring-violet-400', view === tab ? 'bg-violet-500/15 text-violet-200' : 'text-zinc-500 hover:text-zinc-300')}><Icon className="size-4" />{label}</button>
          ))}
        </div>
      </header>

      {!stages.length ? (
        <MessageState icon={Compass} title={`Nenhum ciclo em ${data.year}`} text="Quando o clube fechar o primeiro jogo do ano, a jornada aparece aqui." />
      ) : (
        <>
          <KpiStrip data={data} personal={personal} view={view} scale={scale} />
          {view === 'card' ? (
            <RetrospectivePassport data={data} personal={personal} scale={scale} onSelectMember={selectMember} />
          ) : (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
              <section className="min-w-0 rounded-3xl border border-white/8 bg-white/[0.025] p-4 sm:p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-black text-zinc-200">{stages.length} {stages.length === 1 ? 'ciclo' : 'ciclos'} no mapa</h2>
                  {!journeyActive && <button type="button" onClick={startJourney} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3.5 text-xs font-extrabold text-violet-200 transition hover:bg-violet-500/20"><Footprints className="size-4" />Percorrer ciclos</button>}
                </div>
                {journeyActive && <div className="mb-5"><JourneyControls index={Math.max(0, selectedIndex)} total={stages.length} playing={journeyPlaying} onPrevious={() => stepJourney(-1)} onToggle={() => setJourneyPlaying(playing => !playing)} onNext={() => stepJourney(1)} onStop={stopJourney} /></div>}
                <RetrospectiveMap stages={stages} scope={scope} personal={personal} compare={view === 'personal' ? compare : null} selectedMonth={selectedStage?.month ?? null} scale={scale} onSelect={pickFromMap} />
              </section>
              <div ref={panelRef} className="min-w-0 scroll-mt-4 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto xl:pr-1">
                <RetrospectiveDetailPanel data={data} stage={selectedStage} scope={scope} personal={personal} compare={view === 'personal' ? compare : null} scale={scale} onSelectStage={selectFromPanel} onSelectMember={selectMember} onSelectCompare={selectCompare} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
