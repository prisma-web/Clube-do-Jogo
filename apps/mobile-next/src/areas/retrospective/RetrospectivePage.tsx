import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useRetrospectiveYear } from '@clube-do-jogo/client';
import {
  errorLabels,
  buildRetrospectiveKpis,
  gameCoverUrl,
  gameHref,
  getRetrospectiveAvailability,
  NO_RETROSPECTIVE_COMPARISON,
  parseRetrospectiveView,
  resolveRetrospectiveComparison,
  resolveRetrospectivePersonalId,
  retrospectiveCopy,
  retrospectiveHref,
  retrospectiveMemberName,
  retrospectiveScopeLabels,
  retrospectiveSubtitle,
  RETROSPECTIVE_ONBOARDING_SEEN_KEY,
  RETROSPECTIVE_VIEWS,
  type RetrospectiveAffinity,
  type RetrospectiveView,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { usePref } from '@/lib/prefs';
import { useRatingScale } from '@/lib/rating-scale';
import { getMobileSiteUrl, imageUrl } from '@/platform/config';
import { useBarSpace } from '@/shell/insets';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Segmented } from '@/ui/controls';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { toast } from '@/ui/overlayStore';
import { Screen, TabScreen, type ScreenTab } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { AffinityDetail, AllAffinities } from './compare';
import { ClubOverview, PersonalOverview, StageDetail } from './detail';
import { JourneyDock, useJourney } from './journey';
import { KpiDetail, KpiStrip } from './kpis';
import { RetrospectiveMap } from './map';
import { RetrospectiveOnboarding } from './onboarding';
import { RetrospectivePassport } from './passport';
import { RetrospectiveNav } from './shared';

type Overlay = { kind: 'stage'; month: string } | { kind: 'kpi'; id: string } | { kind: 'affinity'; memberId: string } | { kind: 'affinities' };

interface SheetState {
  open: boolean;
  overlay: Overlay | null;
}

const PREFETCH_TIMEOUT_MS = 6_000;

function useImagesReady(urls: string[]): boolean {
  const key = urls.join('|');
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), PREFETCH_TIMEOUT_MS);
    });
    const prefetch = urls.length ? Image.prefetch(urls).catch(() => false) : Promise.resolve(true);
    void Promise.race([prefetch, timeout]).finally(() => {
      clearTimeout(timer);
      if (alive) setDone(key);
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, urls]);
  return done === key;
}

function LoadingState({ year }: { year: number }) {
  return (
    <Screen title={retrospectiveCopy.title(year)} back="/inicio">
      <View accessibilityLabel={retrospectiveCopy.loading} className="gap-5">
        <Skeleton className="h-24 w-full rounded-card" />
        <View className="flex-row flex-wrap gap-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </View>
        <Skeleton className="h-[26rem] w-full rounded-card" />
      </View>
    </Screen>
  );
}

function YearBar({ data, availability, onChangeYear }: { data: RetrospectiveYearData; availability: ReturnType<typeof getRetrospectiveAvailability>; onChangeYear: (year: number) => void }) {
  return (
    <View className="gap-2">
      {data.availableYears.length > 1 ? (
        <Segmented label={retrospectiveCopy.yearLabel} size="sm" value={String(data.year)} onChange={(option) => onChangeYear(Number(option))} options={data.availableYears.map((option) => ({ value: String(option), label: String(option) }))} />
      ) : null}
      <Text className="text-footnote text-label-2">
        {data.isPartialYear ? retrospectiveCopy.partialYear : ''}
        {retrospectiveCopy.availableUntil(availability)}
      </Text>
    </View>
  );
}

function Experience({ data, availability }: { data: RetrospectiveYearData; availability: ReturnType<typeof getRetrospectiveAvailability> }) {
  const { userId, club } = useApp();
  const params = useLocalSearchParams<{ modo?: string; ciclo?: string; membro?: string; comparar?: string }>();
  const [scale] = useRatingScale();
  const [seen, setSeen] = usePref<boolean>(RETROSPECTIVE_ONBOARDING_SEEN_KEY, false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [view, setView] = useState<RetrospectiveView>(() => parseRetrospectiveView(params.modo));
  const [tabEpoch, setTabEpoch] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(() => (data.stages.some((stage) => stage.month === params.ciclo) ? (params.ciclo ?? null) : null));
  const [memberId, setMemberId] = useState<string | null>(params.membro ?? null);
  const [compareParam, setCompareParam] = useState<string | null>(params.comparar ?? null);
  const [sheet, setSheet] = useState<SheetState>({ open: false, overlay: null });
  const afterClose = useRef<(() => void) | null>(null);
  const dockBottom = useBarSpace() + 8;

  const personalId = resolveRetrospectivePersonalId(data, memberId, userId);
  const personal = personalId ? (data.personalByUserId[personalId] ?? null) : null;
  const personalView = view === 'personal';
  const comparison = useMemo(() => (personalView ? resolveRetrospectiveComparison(data, personal, compareParam) : NO_RETROSPECTIVE_COMPARISON), [compareParam, data, personal, personalView]);
  const stages = data.stages;
  const scope = personalView ? 'personal' : 'club';
  const selectedStage = stages.find((stage) => stage.month === selectedMonth) ?? null;

  const journey = useJourney(stages, selectedMonth, setSelectedMonth);

  const closeSheet = useCallback(() => setSheet((current) => ({ ...current, open: false })), []);

  const closeThen = useCallback(
    (action: () => void) => {
      afterClose.current = action;
      closeSheet();
    },
    [closeSheet],
  );

  const nav = useMemo(
    () => ({
      openGame: (gameId: string) => (sheet.open ? closeThen(() => go(gameHref(gameId))) : go(gameHref(gameId))),
    }),
    [closeThen, sheet.open],
  );

  function openOverlay(overlay: Overlay) {
    setSheet({ open: true, overlay });
  }

  function openStage(month: string) {
    journey.pause();
    setSelectedMonth(month);
    openOverlay({ kind: 'stage', month });
  }

  function onSheetClosed() {
    setSheet((current) => (current.open ? current : { open: false, overlay: null }));
    const action = afterClose.current;
    afterClose.current = null;
    action?.();
  }

  function onSheetClose() {
    if (sheet.overlay?.kind === 'stage' && !journey.active) setSelectedMonth(null);
    closeSheet();
  }

  function changeView(next: RetrospectiveView) {
    if (next === view) return;
    journey.stop();
    setSelectedMonth(null);
    setView(next);
  }

  function selectMember(id: string) {
    setMemberId(id === userId ? null : id);
    if (compareParam === id) setCompareParam(null);
  }

  function openMember(id: string) {
    journey.stop();
    selectMember(id);
    setSelectedMonth(null);
    setView('personal');
    setTabEpoch((epoch) => epoch + 1);
    closeSheet();
  }

  function changeYear(next: number) {
    if (next !== data.year) go(retrospectiveHref(club?.slug, next), { replace: true });
  }

  async function copyLink() {
    const site = getMobileSiteUrl();
    if (!site) return;
    try {
      await Clipboard.setStringAsync(`${site}${retrospectiveHref(club?.slug, data.year)}`);
      toast({ message: retrospectiveCopy.linkCopied });
    } catch {
      toast({ message: errorLabels.generic, tone: 'error' });
    }
  }

  function closeOnboarding() {
    setHelpOpen(false);
    setSeen(true);
  }

  const kpis = (tab: RetrospectiveView) => <KpiStrip data={data} personal={personal} view={tab} scale={scale} onOpen={(id) => openOverlay({ kind: 'kpi', id })} />;

  const mapCard = (tab: RetrospectiveView): ReactNode => {
    const tabScope = tab === 'personal' ? 'personal' : 'club';
    const tabComparison = tab === 'personal' ? comparison : NO_RETROSPECTIVE_COMPARISON;
    return (
      <Card className="p-4">
        <View className="mb-4 min-h-11 flex-row flex-wrap items-center justify-between gap-3">
          <Text accessibilityRole="header" className="text-headline text-label">
            {retrospectiveCopy.cyclesOnMap(stages.length)}
          </Text>
          {journey.active ? null : <Button variant="tinted" size="sm" icon="play" title={retrospectiveCopy.startJourney} onPress={journey.start} />}
        </View>
        <RetrospectiveMap stages={stages} scope={tabScope} personal={personal} comparison={tabComparison} selectedMonth={selectedMonth} scale={scale} onSelect={openStage} />
      </Card>
    );
  };

  const body = (tab: RetrospectiveView): ReactNode => {
    if (!stages.length) return <EmptyState icon="compass" title={retrospectiveCopy.emptyTitle(data.year)} message={retrospectiveCopy.emptyMessage} />;
    return (
      <View className="gap-5">
        <YearBar data={data} availability={availability} onChangeYear={changeYear} />
        {kpis(tab)}
        {tab === 'card' ? (
          <RetrospectivePassport data={data} personal={personal} scale={scale} onSelectMember={selectMember} />
        ) : (
          <>
            {mapCard(tab)}
            {tab === 'personal' && personal ? (
              <PersonalOverview
                data={data}
                personal={personal}
                comparison={comparison}
                scale={scale}
                onSelectStage={openStage}
                onSelectMember={selectMember}
                onSelectCompare={setCompareParam}
                onOpenAffinity={(id) => openOverlay({ kind: 'affinity', memberId: id })}
                onOpenAffinities={() => openOverlay({ kind: 'affinities' })}
              />
            ) : (
              <ClubOverview data={data} scale={scale} onSelectStage={openStage} />
            )}
          </>
        )}
      </View>
    );
  };

  const tabs: ScreenTab<RetrospectiveView>[] = RETROSPECTIVE_VIEWS.map((tab) => ({
    value: tab,
    label: tab === 'card' ? retrospectiveCopy.cardTab : retrospectiveScopeLabels[tab],
    content: body(tab),
  }));

  const overlay = sheet.overlay;
  const kpi = overlay?.kind === 'kpi' ? (buildRetrospectiveKpis(data, personal, view, scale).find((item) => item.id === overlay.id) ?? null) : null;
  const affinity: RetrospectiveAffinity | null = overlay?.kind === 'affinity' && personal ? (personal.affinities.find((item) => item.profile.id === overlay.memberId) ?? null) : null;
  const sheetStage = overlay?.kind === 'stage' ? (stages.find((stage) => stage.month === overlay.month) ?? null) : null;

  let sheetTitle: string = retrospectiveCopy.title(data.year);
  let sheetDescription: string | undefined;
  let sheetBody: ReactNode = <View />;
  if (sheetStage) {
    sheetTitle = sheetStage.game.title;
    sheetDescription = sheetStage.label;
    sheetBody = <StageDetail stage={sheetStage} scope={scope} personal={personal} comparison={comparison} scale={scale} onBack={onSheetClose} onOpenMember={openMember} />;
  } else if (kpi) {
    sheetTitle = `${kpi.label} · ${kpi.value}`;
    sheetDescription = kpi.explanation;
    sheetBody = <KpiDetail kpi={kpi} onPick={openStage} />;
  } else if (affinity && personal) {
    sheetTitle = retrospectiveCopy.affinityDetailTitle(retrospectiveMemberName(affinity.profile));
    sheetDescription = retrospectiveCopy.affinityDetailDescription;
    sheetBody = (
      <AffinityDetail
        personal={personal}
        affinity={affinity}
        scale={scale}
        onSelectStage={openStage}
        onCompare={() => {
          setCompareParam(affinity.profile.id);
          closeSheet();
        }}
      />
    );
  } else if (overlay?.kind === 'affinities' && personal) {
    sheetTitle = retrospectiveCopy.allAffinities;
    sheetDescription = retrospectiveCopy.allAffinitiesDescription(personal.isSelf, retrospectiveMemberName(personal.profile));
    sheetBody = <AllAffinities affinities={personal.affinities} scale={scale} onOpen={(item) => openOverlay({ kind: 'affinity', memberId: item.profile.id })} />;
  }

  return (
    <RetrospectiveNav value={nav}>
      <View className="flex-1">
        <TabScreen
          key={tabEpoch}
          title={retrospectiveCopy.title(data.year)}
          subtitle={retrospectiveSubtitle(view, personal)}
          back="/inicio"
          label={retrospectiveCopy.modesLabel}
          tabs={tabs}
          value={view}
          onChange={changeView}
          trailing={
            <>
              <IconButton icon="circle-help" variant="plain" label={retrospectiveCopy.help} onPress={() => setHelpOpen(true)} />
              <IconButton icon="copy" variant="plain" label={retrospectiveCopy.copyLink} onPress={() => void copyLink()} />
            </>
          }
        />
        {view === 'card' ? null : <JourneyDock journey={journey} stage={selectedStage} total={stages.length} bottom={dockBottom} onOpen={() => selectedStage && openStage(selectedStage.month)} />}
      </View>
      <Sheet open={sheet.open} onClose={onSheetClose} onClosed={onSheetClosed} title={sheetTitle} description={sheetDescription} size="half">
        {sheetBody}
      </Sheet>
      <RetrospectiveOnboarding open={helpOpen || !seen} onClose={closeOnboarding} />
    </RetrospectiveNav>
  );
}

export function RetrospectivePage({ year }: { year: number }) {
  const availability = getRetrospectiveAvailability();
  const query = useRetrospectiveYear(year, availability.active);
  const covers = useMemo(() => {
    const data = query.data;
    if (!data) return [];
    const urls = data.stages.map((stage) => imageUrl(gameCoverUrl(stage.game.image_url)));
    const avatars = data.members.map((member) => imageUrl(member.avatar_url));
    return [...urls, ...avatars].filter((url): url is string => Boolean(url));
  }, [query.data]);
  const ready = useImagesReady(covers);

  if (!availability.active) {
    return (
      <Screen title={retrospectiveCopy.title(year)} back="/inicio">
        <EmptyState icon="calendar-clock" title={retrospectiveCopy.closedTitle(availability.year)} message={retrospectiveCopy.closedMessage(availability)} />
      </Screen>
    );
  }
  if (query.data) return ready ? <Experience data={query.data} availability={availability} /> : <LoadingState year={year} />;
  if (query.error) {
    return (
      <Screen title={retrospectiveCopy.title(year)} back="/inicio">
        <EmptyState icon="triangle-alert" title={retrospectiveCopy.errorTitle} message={query.error.message || retrospectiveCopy.errorFallback} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void query.refetch()} />} />
      </Screen>
    );
  }
  return <LoadingState year={year} />;
}
