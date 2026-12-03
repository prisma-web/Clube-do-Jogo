import { useState } from 'react';
import { Pressable, Share, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  computeRetrospectiveClubComparison,
  computeRetrospectiveMemberComparison,
  getRetrospectiveAvailability,
  parseRetrospectiveCompareParam,
  retrospectiveScopeLabels,
  type RetrospectiveAffinity,
  type RetrospectiveComparisonTarget,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Chip } from '@/components/Chip';
import { Screen } from '@/components/Screen';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { getCanonicalRetrospectiveUrl } from '@/features/media/canonical-url';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useApp } from '@/state/app-provider';
import { useRetrospectiveYear, useRetrospectiveYears } from '@/state/retrospective-queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { detailSheetTitle, RetrospectiveDetailView, type RetrospectiveDetail } from './RetrospectiveDetailSheet';
import { RetrospectiveOnboardingSheet } from './RetrospectiveOnboardingSheet';
import { ClubOverview, CompareSelector, MemberSelector, PersonalOverview, type RetrospectiveResolvedComparison } from './RetrospectiveOverview';
import { RetrospectivePassport } from './RetrospectivePassport';
import { RetrospectiveStageView, stageSheetTitle } from './RetrospectiveStageSheet';
import { RetrospectiveTrail } from './RetrospectiveTrail';
import {
  effectiveComparison,
  RETROSPECTIVE_SEASON_BADGE,
  retrospectiveCompareParam,
  retrospectiveKpis,
  stageMonthTag,
  type RetrospectiveAffinityContext,
  type RetrospectiveKpi,
  type RetrospectiveKpiId,
  type RetrospectiveView,
} from './retrospective-format';
import { AnimatedPressable, useFadeEntrance, useStaggeredEntrance } from './retrospective-motion';
import { SwipePanels, useSlidingIndicator } from '@/components/SwipeTabs';
import { useRetrospectiveFlag } from './use-retrospective-flag';

const VIEWS: ReadonlyArray<{ id: RetrospectiveView; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { id: 'club', label: retrospectiveScopeLabels.club, icon: 'earth-outline' },
  { id: 'personal', label: retrospectiveScopeLabels.personal, icon: 'person-outline' },
  { id: 'card', label: 'Cartão', icon: 'id-card-outline' },
];
const VIEW_IDS = VIEWS.map(option => option.id);

const KPI_ICONS: Readonly<Record<RetrospectiveKpiId, keyof typeof Ionicons.glyphMap>> = {
  cycles: 'map-outline',
  finished: 'checkmark-done-outline',
  hours: 'time-outline',
  comments: 'chatbubbles-outline',
};

type RetrospectiveOverlay = { kind: 'stage'; index: number } | { kind: 'detail'; detail: RetrospectiveDetail };

interface ExperienceProps {
  initialYear?: number;
  initialScope?: RetrospectiveView;
  initialMemberId?: string;
  initialCompare?: string;
}

export function RetrospectiveExperience(props: ExperienceProps) {
  const availability = getRetrospectiveAvailability();
  if (!availability.active) {
    return (
      <Screen edges={[]}>
        <EmptyState
          icon="hourglass-outline"
          title={`Retrospectiva ${availability.year} encerrada`}
          description={`Este especial ficou disponível até ${availability.endsLabel}.`}
        />
      </Screen>
    );
  }
  return <RetrospectiveJourney {...props} defaultYear={availability.year} />;
}

function resolveComparison(
  data: RetrospectiveYearData,
  personal: RetrospectivePersonalSummary | null,
  target: RetrospectiveComparisonTarget,
): RetrospectiveResolvedComparison {
  if (!personal) return { kind: 'none' };
  if (target.kind === 'club') return { kind: 'club', club: computeRetrospectiveClubComparison(data, personal) };
  const compare = target.kind === 'member' ? data.personalByUserId[target.memberId] : undefined;
  return compare ? { kind: 'member', compare, comparison: computeRetrospectiveMemberComparison(personal, compare) } : { kind: 'none' };
}

function RetrospectiveJourney({ initialYear, initialScope, initialMemberId, initialCompare, defaultYear }: ExperienceProps & { defaultYear: number }) {
  const styles = useStyles();
  const router = useRouter();
  const { userId } = useApp();
  const [scale] = useRatingScale();
  const [year, setYear] = useState(() => initialYear ?? defaultYear);
  const [view, setView] = useState<RetrospectiveView>(initialScope ?? 'club');
  const [memberId, setMemberId] = useState<string | null>(initialMemberId ?? null);
  const [compareTarget, setCompareTarget] = useState<RetrospectiveComparisonTarget>(() => parseRetrospectiveCompareParam(initialCompare, initialMemberId));
  const [overlays, setOverlays] = useState<RetrospectiveOverlay[]>([]);
  const [onboardingSeen, markOnboardingSeen] = useRetrospectiveFlag('onboarding-seen', defaultYear);
  const [helpOpen, setHelpOpen] = useState(false);
  const yearQuery = useRetrospectiveYear(year);
  const yearsQuery = useRetrospectiveYears();
  const contentEntering = useFadeEntrance();
  const data = yearQuery.data;

  function refresh() {
    void yearQuery.refetch();
    void yearsQuery.refetch();
  }

  if (!data) {
    return (
      <Screen edges={[]}>
        {yearQuery.isError ? (
          <ErrorState message={yearQuery.error.message} onRetry={refresh} />
        ) : (
          <LoadingState label="Desenhando o mapa do ano…" />
        )}
      </Screen>
    );
  }

  const years = [...new Set([...data.availableYears, ...(yearsQuery.data ?? []), year])].sort((left, right) => left - right);
  const personalId = memberId ?? userId ?? data.members[0]?.id ?? null;
  const personal = personalId ? data.personalByUserId[personalId] ?? null : null;
  const cardMember = memberId ? data.personalByUserId[memberId] ?? null : null;
  const personalTarget = effectiveComparison(compareTarget, personalId, data.personalByUserId);
  const target = view === 'personal' ? personalTarget : { kind: 'none' as const };
  const comparison = resolveComparison(data, personal, personalTarget);
  const baseComparison = resolveComparison(data, personal, { kind: 'none' });
  const sheetMember = view === 'personal' ? personal : null;
  const shareMemberId = view === 'personal' ? personal?.profile.id ?? null : view === 'card' ? cardMember?.profile.id ?? null : null;
  const shareUrl = getCanonicalRetrospectiveUrl(year, shareMemberId, view === 'personal' ? retrospectiveCompareParam(target) : null);
  const top = overlays[overlays.length - 1] ?? null;

  function pushOverlay(entry: RetrospectiveOverlay) {
    setOverlays(current => [...current, entry]);
  }

  function closeOverlays() {
    setOverlays([]);
  }

  function selectYear(next: number) {
    closeOverlays();
    setYear(next);
  }

  function selectMember(id: string | null) {
    setMemberId(id);
    if (id && compareTarget.kind === 'member' && compareTarget.memberId === id) setCompareTarget({ kind: 'none' });
  }

  function openMonth(month: string) {
    const index = data?.stages.findIndex(stage => stage.month === month) ?? -1;
    if (index >= 0) pushOverlay({ kind: 'stage', index });
  }

  function changeStage(index: number) {
    setOverlays(current => [...current.slice(0, -1), { kind: 'stage', index }]);
  }

  function openGame(gameId: string) {
    closeOverlays();
    router.push({ pathname: '/(app)/jogos/[id]', params: { id: gameId } });
  }

  function showMember(id: string) {
    closeOverlays();
    setView('personal');
    selectMember(id);
  }

  function compareWith(id: string) {
    closeOverlays();
    setView('personal');
    setCompareTarget({ kind: 'member', memberId: id });
  }

  function openAffinity(role: RetrospectiveAffinityContext, affinity: RetrospectiveAffinity) {
    if (personal) pushOverlay({ kind: 'detail', detail: { kind: 'affinity', role, owner: personal.profile, affinity } });
  }

  function openKpi(kpi: RetrospectiveKpi) {
    pushOverlay({ kind: 'detail', detail: { kind: 'kpi', kpi } });
  }

  function closeOnboarding() {
    setHelpOpen(false);
    markOnboardingSeen();
  }

  async function share() {
    if (!shareUrl) return;
    const subject = shareMemberId ? data?.personalByUserId[shareMemberId]?.profile.name ?? null : null;
    const title = subject ? `Retrospectiva ${year} de ${subject} no Clube do Jogo` : `Retrospectiva ${year} do Clube do Jogo`;
    try {
      await Share.share({ message: `${title}\n${shareUrl}` });
    } catch {
    }
  }

  return (
    <Screen edges={[]} onRefresh={refresh} refreshing={yearQuery.isRefetching}>
      <JourneyHeader
        data={data}
        onStart={() => pushOverlay({ kind: 'stage', index: 0 })}
        onHelp={() => setHelpOpen(true)}
        onShare={shareUrl ? share : null}
      />
      <SegmentedTabs view={view} onChange={setView} />
      {years.length > 1 ? (
        <View style={styles.years}>
          {years.map(option => (
            <Chip key={option} label={String(option)} selected={option === year} onPress={() => selectYear(option)} />
          ))}
        </View>
      ) : null}
      {yearQuery.isError ? <ErrorState message={yearQuery.error.message} onRetry={refresh} /> : null}

      <SwipePanels tabs={VIEW_IDS} value={view} onChange={setView}>
        {tab => (
          <Animated.View key={year} entering={contentEntering}>
            {tab !== 'club' ? (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>{tab === 'card' ? 'Card de' : 'Membro'}</Text>
                <MemberSelector
                  members={data.members}
                  selectedId={tab === 'card' ? memberId : personalId}
                  onSelect={selectMember}
                  leading={tab === 'card' ? { label: 'Clube', icon: 'earth-outline' } : undefined}
                />
              </View>
            ) : null}
            {tab === 'personal' && personal ? (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Comparar com</Text>
                <CompareSelector members={data.members} target={personalTarget} excludeId={personalId} onChange={setCompareTarget} />
              </View>
            ) : null}

            {data.stages.length === 0 ? (
              <EmptyState icon="map-outline" title={`Nenhum ciclo em ${data.year}`} description="Quando o clube fechar o primeiro jogo do mês, o mapa do ano aparece aqui." />
            ) : tab === 'card' ? (
              <RetrospectivePassport data={data} member={cardMember} scale={scale} />
            ) : (
              <>
                <KpiStrip kpis={retrospectiveKpis(data, tab === 'personal' ? personal : null)} onOpen={openKpi} />
                <RetrospectiveTrail
                  stages={data.stages}
                  member={tab === 'personal' ? personal : null}
                  compare={tab === 'personal' ? comparison : baseComparison}
                  scale={scale}
                  endLabel={data.isPartialYear ? 'Próxima parada em breve' : `Fim de ${data.year}`}
                  onOpenStage={index => pushOverlay({ kind: 'stage', index })}
                />
                {tab === 'club' ? (
                  <ClubOverview data={data} scale={scale} onOpenMonth={openMonth} />
                ) : personal ? (
                  <PersonalOverview member={personal} comparison={comparison} scale={scale} onOpenMonth={openMonth} onOpenAffinity={openAffinity} />
                ) : (
                  <EmptyState icon="person-outline" title="Membro sem retrospectiva" description="Escolha outro membro para ver a jornada do ano." />
                )}
              </>
            )}
          </Animated.View>
        )}
      </SwipePanels>

      <Sheet
        visible={top !== null}
        title={top?.kind === 'stage' && data.stages[top.index] ? stageSheetTitle(data.stages[top.index]) : top?.kind === 'detail' ? detailSheetTitle(top.detail) : 'Ciclo'}
        onClose={closeOverlays}
        onBack={overlays.length > 1 ? () => setOverlays(current => current.slice(0, -1)) : undefined}
      >
        {top?.kind === 'stage' ? (
          <RetrospectiveStageView
            key={overlays.length}
            stages={data.stages}
            index={top.index}
            member={sheetMember}
            scale={scale}
            onChangeIndex={changeStage}
            onOpenGame={openGame}
            onSelectMember={showMember}
          />
        ) : top?.kind === 'detail' ? (
          <RetrospectiveDetailView key={overlays.length} detail={top.detail} scale={scale} onOpenMonth={openMonth} onCompare={compareWith} />
        ) : null}
      </Sheet>
      <RetrospectiveOnboardingSheet visible={top === null && (helpOpen || onboardingSeen === false)} onClose={closeOnboarding} />
    </Screen>
  );
}

function JourneyHeader({ data, onStart, onHelp, onShare }: {
  data: RetrospectiveYearData;
  onStart: () => void;
  onHelp: () => void;
  onShare: (() => void) | null;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const first = data.stages[0];
  const last = data.stages[data.stages.length - 1];
  const range = first && last ? `${stageMonthTag(first)} – ${stageMonthTag(last)} · ${data.stages.length} ciclos` : 'Nenhum ciclo ainda';
  const disabled = data.stages.length === 0;
  return (
    <View style={styles.headerBlock}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={styles.kickerRow}>
            <Text style={styles.kicker}>Retrospectiva</Text>
            <View style={styles.seasonBadge}>
              <Ionicons name="hourglass-outline" size={10} color={colors.amber300} />
              <Text style={styles.seasonLabel}>{RETROSPECTIVE_SEASON_BADGE}</Text>
            </View>
          </View>
          <Text style={styles.title}>Mapa-Múndi {data.year}</Text>
          <Text style={styles.subtitle}>{range}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={onHelp} accessibilityRole="button" accessibilityLabel="Como funciona a retrospectiva" hitSlop={6} style={styles.iconButton}>
            <Ionicons name="help-circle-outline" size={20} color={colors.zinc300} />
          </Pressable>
          {onShare ? (
            <Pressable onPress={onShare} accessibilityRole="button" accessibilityLabel="Compartilhar o link público da retrospectiva" hitSlop={6} style={styles.iconButton}>
              <Ionicons name="share-outline" size={19} color={colors.zinc300} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <Pressable
        onPress={onStart}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Percorrer o ano ciclo a ciclo"
        accessibilityState={{ disabled }}
        style={[styles.journeyButton, disabled && styles.disabled]}
      >
        <Ionicons name="footsteps-outline" size={16} color={colors.primaryOn} />
        <Text style={styles.journeyLabel}>Percorrer o ano</Text>
      </Pressable>
    </View>
  );
}

function SegmentedTabs({ view, onChange }: { view: RetrospectiveView; onChange: (view: RetrospectiveView) => void }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const segmentWidth = width / VIEWS.length;
  const indicatorStyle = useSlidingIndicator(Math.max(0, VIEWS.findIndex(option => option.id === view)), segmentWidth);

  function onLayout(event: LayoutChangeEvent) {
    setWidth(event.nativeEvent.layout.width);
  }

  return (
    <View style={styles.segments}>
      <View style={styles.segmentRow} onLayout={onLayout} accessibilityRole="tablist">
        {width > 0 ? <Animated.View pointerEvents="none" style={[styles.segmentIndicator, indicatorStyle]} /> : null}
        {VIEWS.map(option => (
          <SegmentButton key={option.id} label={option.label} icon={option.icon} selected={view === option.id} onPress={() => onChange(option.id)} />
        ))}
      </View>
    </View>
  );
}

function SegmentButton({ label, icon, selected, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; selected: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={styles.segment}
    >
      <Ionicons name={icon} size={14} color={selected ? colors.violet300 : colors.zinc500} />
      <Text style={[styles.segmentLabel, selected && styles.segmentLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function KpiStrip({ kpis, onOpen }: { kpis: readonly RetrospectiveKpi[]; onOpen: (kpi: RetrospectiveKpi) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.kpis}>
      {kpis.map((kpi, index) => <KpiTile key={kpi.id} kpi={kpi} index={index} onPress={() => onOpen(kpi)} />)}
    </View>
  );
}

function KpiTile({ kpi, index, onPress }: { kpi: RetrospectiveKpi; index: number; onPress: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const entering = useStaggeredEntrance(index);
  return (
    <AnimatedPressable
      entering={entering}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${kpi.label}: ${kpi.value}. Ver detalhes`}
      style={styles.kpi}
    >
      <View style={styles.kpiTop}>
        <Ionicons name={KPI_ICONS[kpi.id]} size={15} color={colors.violet300} />
        <Ionicons name="chevron-forward" size={12} color={colors.zinc600} />
      </View>
      <Text style={styles.kpiValue} numberOfLines={1}>{kpi.value}</Text>
      <Text style={styles.kpiLabel} numberOfLines={1}>{kpi.label}</Text>
    </AnimatedPressable>
  );
}

const useStyles = themedStyles(colors => ({
  headerBlock: { gap: spacing.md, marginBottom: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headerText: { flex: 1, gap: 2 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  kicker: { ...typography.tiny, color: colors.violet300 },
  seasonBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radii.full, borderWidth: 1, borderColor: 'rgba(251,191,36,0.35)', backgroundColor: 'rgba(251,191,36,0.08)', paddingHorizontal: 6, paddingVertical: 1 },
  seasonLabel: { ...typography.tiny, color: colors.amber300 },
  title: { ...typography.h1, color: colors.foreground },
  subtitle: { ...typography.small, color: colors.zinc500 },
  headerActions: { flexDirection: 'row', gap: spacing.xs },
  iconButton: { width: 38, height: 38, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  journeyButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 40, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.md },
  journeyLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  disabled: { opacity: 0.4 },
  segments: { borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: 4, marginBottom: spacing.md },
  segmentRow: { flexDirection: 'row' },
  segmentIndicator: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.violet400 },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36, borderRadius: radii.full },
  segmentLabel: { ...typography.small, color: colors.zinc500 },
  segmentLabelActive: { color: colors.violet300, fontWeight: '800' },
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  block: { gap: spacing.xs, marginBottom: spacing.md },
  blockLabel: { ...typography.tiny, color: colors.zinc500 },
  kpis: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  kpi: { flex: 1, gap: 2, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, padding: spacing.sm },
  kpiTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kpiValue: { ...typography.h3, color: colors.foreground },
  kpiLabel: { ...typography.tiny, color: colors.zinc500 },
}));
