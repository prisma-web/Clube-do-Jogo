'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarClock,
  Compass,
  Footprints,
  Globe,
  HelpCircle,
  IdCard,
  Link2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react';
import {
  apiRoutes,
  type ApiResult,
} from '@clube-do-jogo/data';
import {
  getRetrospectiveAvailability,
  retrospectiveScopeLabels,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { LEGACY_CLUB_ID } from '@clube-do-jogo/data';
import { useApp } from '@/components/app-provider';
import { useClub } from '@/components/club-provider';
import { Skeleton } from '@/components/ui/skeleton';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { useUrlQuery } from '@/hooks/use-url-state';
import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { RetrospectiveDetailPanel } from './retrospective-detail-panel';
import { KpiStrip } from './retrospective-kpis';
import { RetrospectiveMap } from './retrospective-map';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';
import { RetrospectiveOnboarding } from './retrospective-onboarding';
import { RetrospectivePassport } from './retrospective-passport';
import { memberName, resolveComparison, type RetrospectiveView } from './retrospective-shared';

const JOURNEY_STEP_MS = 4_500;
const ONBOARDING_SEEN_KEY = 'clube-do-jogo:retrospective-onboarding-seen:2026';
const LOAD_ERROR = 'Não foi possível carregar a retrospectiva.';

async function readPublicYear(year: number): Promise<RetrospectiveYearData> {
  const response = await apiFetch(apiRoutes.retrospectivePublic.path(year));
  const body = await response.json().catch(() => null) as ApiResult<'retrospectivePublic'> | null;
  if (!body) throw new Error(LOAD_ERROR);
  if ('error' in body) throw new Error(body.error || LOAD_ERROR);
  if (!response.ok) throw new Error(LOAD_ERROR);
  return body;
}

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

function ViewTabs({ view, onChange }: { view: RetrospectiveView; onChange: (view: RetrospectiveView) => void }) {
  const reduced = useRetrospectiveReducedMotion();
  return (
    <div role="tablist" aria-label="Modo da retrospectiva" className="app-tabs relative mt-5 grid grid-cols-3 rounded-2xl border border-white/8 bg-black/20 p-1">
      {viewTabs.map(({ view: tab, label, icon: Icon }) => {
        const active = view === tab;
        return (
          <button key={tab} type="button" role="tab" aria-selected={active} onClick={() => onChange(tab)} className={cn('relative inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet-400', active ? 'text-violet-200' : 'text-zinc-500 hover:text-zinc-300')}>
            {active && <motion.span layoutId="retro-view-tab" aria-hidden="true" className="absolute inset-0 rounded-xl bg-violet-500/15" transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 38 }} />}
            <span className="relative inline-flex items-center gap-1.5"><Icon className="size-4" />{label}</span>
          </button>
        );
      })}
    </div>
  );
}

function HeaderAction({ icon: Icon, label, onClick }: { icon: React.ComponentType<{ className?: string }>; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/8 bg-black/20 px-3 text-xs font-extrabold text-zinc-300 transition hover:border-violet-400/30 hover:text-white">
      <Icon className="size-4 text-violet-300" />{label}
    </button>
  );
}

export function RetrospectiveExperience({ initialYear }: { initialYear: number }) {
  const { user, authLoading, isDemo, dataClient, notify } = useApp();
  const { clubId } = useClub();
  const publicLink = !user || clubId === LEGACY_CLUB_ID;
  const [scale] = useRatingScale();
  const router = useRouter();
  const [params, setParams] = useUrlQuery();
  const reduced = useRetrospectiveReducedMotion();
  const year = initialYear;
  const availability = getRetrospectiveAvailability();
  const userId = user?.id ?? null;
  const query = useStaleQuery<RetrospectiveYearData>(
    `retrospective:${year}:${userId ?? 'public'}:${isDemo}`,
    () => userId ? dataClient.retrospective.readYear({ userId, year, isDemo }) : readPublicYear(year),
    availability.active && !authLoading,
    { staleTime: 120_000 },
  );
  const [onboardingSeen, markOnboardingSeen] = useStoredFlag(ONBOARDING_SEEN_KEY, true);
  const [helpOpen, setHelpOpen] = useState(false);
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
      : userId && data.personalByUserId[userId] ? userId : data.members[0]?.id ?? null
    : null;
  const personal = data && personalId ? data.personalByUserId[personalId] ?? null : null;
  const comparison = useMemo(() => (data && view === 'personal' ? resolveComparison(data, personal, compareParam) : { kind: 'none' as const }), [compareParam, data, personal, view]);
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
    setParams({ membro: id === userId ? null : id, comparar: compareParam === id ? null : compareParam });
  }

  function openMember(id: string) {
    stopJourney();
    setParams({ modo: viewParams.personal, membro: id === userId ? null : id, comparar: compareParam === id ? null : compareParam });
  }

  function selectCompare(param: string | null) {
    setParams({ comparar: param });
  }

  function closeOnboarding() {
    setHelpOpen(false);
    markOnboardingSeen();
  }

  async function copyPublicLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/retrospectiva/${year}${window.location.search}`);
      notify('Link público copiado. Qualquer pessoa com o link pode ver a retrospectiva.');
    } catch {
      notify('Não foi possível copiar o link. Copie o endereço da barra do navegador.');
    }
  }

  function changeYear(next: number) {
    if (next === year) return;
    router.push(`${window.location.pathname.replace(/\/retrospectiva(?:\/\d{4})?$/, '')}/retrospectiva/${next}${window.location.search}`);
  }

  if (!availability.active) {
    return <MessageState icon={CalendarClock} title={`Retrospectiva ${availability.year} encerrada`} text={`Este especial ficou disponível até ${availability.endsLabel}.`} />;
  }
  if (authLoading || query.isInitialLoading || (!data && !query.error)) return <LoadingState />;
  if (!data) {
    return <MessageState icon={TriangleAlert} title="Não foi possível abrir a retrospectiva" text={query.error?.message || 'Tente novamente em instantes.'} action={<button type="button" onClick={() => void query.refresh()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-extrabold"><RotateCcw className="size-4" />Tentar de novo</button>} />;
  }

  const subtitle = view === 'personal' && personal
    ? personal.isSelf ? 'Sua jornada pelos ciclos do clube' : `A jornada de ${memberName(personal.profile)} pelos ciclos do clube`
    : view === 'card' ? 'Um cartão do ano para guardar ou compartilhar' : 'A jornada do clube, ciclo a ciclo';
  const viewTransition = reduced ? { duration: 0 } : { duration: 0.26, ease: EASE_OUT };

  return (
    <div className="mx-auto max-w-6xl animate-fade-in space-y-5">
      <RetrospectiveOnboarding open={helpOpen || !onboardingSeen} onClose={closeOnboarding} />
      <header className="relative overflow-hidden rounded-[28px] border border-white/8 bg-white/[0.025] p-5 sm:p-6">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-violet-500/10 to-transparent" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-violet-300">
              Retrospectiva
              {data.isPartialYear && <span className="rounded-full border border-violet-400/25 px-2 py-0.5 text-[9px] tracking-wider text-violet-200">Ano em andamento</span>}
              <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[9px] tracking-wider text-amber-200">Disponível até 31 jan 2027</span>
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Mapa-Múndi {data.year}</h1>
            <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <HeaderAction icon={HelpCircle} label="Como funciona" onClick={() => setHelpOpen(true)} />
              {publicLink && <HeaderAction icon={Link2} label="Copiar link público" onClick={() => void copyPublicLink()} />}
            </div>
          </div>
          {data.availableYears.length > 1 && (
            <div role="radiogroup" aria-label="Ano" className="flex flex-wrap gap-1.5">
              {data.availableYears.map(option => (
                <button key={option} type="button" role="radio" aria-checked={option === data.year} onClick={() => changeYear(option)} className={cn('h-9 rounded-xl px-3 text-xs font-black tabular-nums transition', option === data.year ? 'bg-violet-500/15 text-violet-200' : 'text-zinc-500 hover:text-zinc-200')}>{option}</button>
              ))}
            </div>
          )}
        </div>
        <ViewTabs view={view} onChange={changeView} />
      </header>

      {!stages.length ? (
        <MessageState icon={Compass} title={`Nenhum ciclo em ${data.year}`} text="Quando o clube fechar o primeiro jogo do ano, a jornada aparece aqui." />
      ) : (
        <>
          <KpiStrip data={data} personal={personal} view={view} scale={scale} onSelectStage={selectStage} />
          <AnimatePresence mode="wait" initial={false}>
          {view === 'card' ? (
            <motion.div key="card" initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reduced ? undefined : { opacity: 0, y: -6 }} transition={viewTransition}>
              <RetrospectivePassport data={data} personal={personal} scale={scale} onSelectMember={selectMember} />
            </motion.div>
          ) : (
            <motion.div key="map" initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reduced ? undefined : { opacity: 0, y: -6 }} transition={viewTransition} className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
              <section className="min-w-0 rounded-3xl border border-white/8 bg-white/[0.025] p-4 sm:p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-black text-zinc-200">{stages.length} {stages.length === 1 ? 'ciclo' : 'ciclos'} no mapa</h2>
                  {!journeyActive && <button type="button" onClick={startJourney} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3.5 text-xs font-extrabold text-violet-200 transition hover:bg-violet-500/20"><Footprints className="size-4" />Percorrer ciclos</button>}
                </div>
                {journeyActive && <div className="mb-5"><JourneyControls index={Math.max(0, selectedIndex)} total={stages.length} playing={journeyPlaying} onPrevious={() => stepJourney(-1)} onToggle={() => setJourneyPlaying(playing => !playing)} onNext={() => stepJourney(1)} onStop={stopJourney} /></div>}
                <RetrospectiveMap stages={stages} scope={scope} personal={personal} comparison={comparison} selectedMonth={selectedStage?.month ?? null} scale={scale} onSelect={pickFromMap} />
              </section>
              <div ref={panelRef} className="min-w-0 scroll-mt-4 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto xl:pr-1">
                <RetrospectiveDetailPanel data={data} stage={selectedStage} scope={scope} personal={personal} comparison={comparison} scale={scale} signedIn={Boolean(user)} onSelectStage={selectFromPanel} onSelectMember={selectMember} onOpenMember={openMember} onSelectCompare={selectCompare} />
              </div>
            </motion.div>
          )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}
