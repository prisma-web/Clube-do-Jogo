import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { retrospectiveScopeLabels, type RetrospectivePersonalSummary, type RetrospectiveYearData } from '@clube-do-jogo/domain';
import { Chip } from '@/components/Chip';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useApp } from '@/state/app-provider';
import { useRetrospectiveYear, useRetrospectiveYears } from '@/state/retrospective-queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { ClubOverview, MemberSelector, PersonalOverview } from './RetrospectiveOverview';
import { RetrospectivePassport } from './RetrospectivePassport';
import { RetrospectiveStageSheet } from './RetrospectiveStageSheet';
import { RetrospectiveTrail } from './RetrospectiveTrail';
import { currentRetrospectiveYear, formatHours, stageMonthTag, type RetrospectiveView } from './retrospective-format';

const VIEWS: ReadonlyArray<{ id: RetrospectiveView; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { id: 'club', label: retrospectiveScopeLabels.club, icon: 'earth-outline' },
  { id: 'personal', label: retrospectiveScopeLabels.personal, icon: 'person-outline' },
  { id: 'card', label: 'Cartão', icon: 'id-card-outline' },
];

export function RetrospectiveExperience({ initialYear, initialScope, initialMemberId }: {
  initialYear?: number;
  initialScope?: RetrospectiveView;
  initialMemberId?: string;
}) {
  const styles = useStyles();
  const router = useRouter();
  const { userId } = useApp();
  const [scale] = useRatingScale();
  const [year, setYear] = useState(() => initialYear ?? currentRetrospectiveYear());
  const [view, setView] = useState<RetrospectiveView>(initialScope ?? 'club');
  const [memberId, setMemberId] = useState<string | null>(initialMemberId ?? null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const yearQuery = useRetrospectiveYear(year);
  const yearsQuery = useRetrospectiveYears();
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
  const compare = view === 'personal' && compareId && compareId !== personalId ? data.personalByUserId[compareId] ?? null : null;
  const sheetMember = view === 'personal' ? personal : null;

  function selectYear(next: number) {
    setOpenIndex(null);
    setYear(next);
  }

  function selectMember(id: string | null) {
    setMemberId(id);
    if (id && id === compareId) setCompareId(null);
  }

  function openMonth(month: string) {
    const index = data?.stages.findIndex(stage => stage.month === month) ?? -1;
    if (index >= 0) setOpenIndex(index);
  }

  function openGame(gameId: string) {
    setOpenIndex(null);
    router.push({ pathname: '/(app)/jogos/[id]', params: { id: gameId } });
  }

  return (
    <Screen edges={[]} onRefresh={refresh} refreshing={yearQuery.isRefetching}>
      <JourneyHeader data={data} onStart={() => setOpenIndex(0)} />
      <View style={styles.segments} accessibilityRole="tablist">
        {VIEWS.map(option => (
          <SegmentButton key={option.id} label={option.label} icon={option.icon} selected={view === option.id} onPress={() => setView(option.id)} />
        ))}
      </View>
      {years.length > 1 ? (
        <View style={styles.years}>
          {years.map(option => (
            <Chip key={option} label={String(option)} selected={option === year} onPress={() => selectYear(option)} />
          ))}
        </View>
      ) : null}
      {yearQuery.isError ? <ErrorState message={yearQuery.error.message} onRetry={refresh} /> : null}

      {view !== 'club' ? (
        <View style={styles.block}>
          <Text style={styles.blockLabel}>{view === 'card' ? 'Card de' : 'Membro'}</Text>
          <MemberSelector
            members={data.members}
            selectedId={view === 'card' ? memberId : personalId}
            onSelect={selectMember}
            leading={view === 'card' ? { label: 'Clube', icon: 'earth-outline' } : undefined}
          />
        </View>
      ) : null}
      {view === 'personal' && personal ? (
        <View style={styles.block}>
          <Text style={styles.blockLabel}>Comparar com</Text>
          <MemberSelector
            members={data.members}
            selectedId={compare ? compare.profile.id : null}
            onSelect={setCompareId}
            leading={{ label: 'Ninguém', icon: 'remove-circle-outline' }}
            excludeId={personalId}
          />
        </View>
      ) : null}

      {data.stages.length === 0 ? (
        <EmptyState icon="map-outline" title={`Nenhum ciclo em ${data.year}`} description="Quando o clube fechar o primeiro jogo do mês, o mapa do ano aparece aqui." />
      ) : view === 'card' ? (
        <RetrospectivePassport data={data} member={cardMember} scale={scale} />
      ) : (
        <>
          <KpiStrip data={data} member={view === 'personal' ? personal : null} />
          <RetrospectiveTrail
            stages={data.stages}
            member={view === 'personal' ? personal : null}
            compare={compare}
            scale={scale}
            endLabel={data.isPartialYear ? 'Próxima parada em breve' : `Fim de ${data.year}`}
            onOpenStage={setOpenIndex}
          />
          {view === 'club' ? (
            <ClubOverview data={data} scale={scale} onOpenMonth={openMonth} />
          ) : personal ? (
            <PersonalOverview member={personal} compare={compare} scale={scale} onOpenMonth={openMonth} />
          ) : (
            <EmptyState icon="person-outline" title="Membro sem retrospectiva" description="Escolha outro membro para ver a jornada do ano." />
          )}
        </>
      )}

      <RetrospectiveStageSheet
        stages={data.stages}
        index={openIndex}
        member={sheetMember}
        scale={scale}
        onChangeIndex={setOpenIndex}
        onClose={() => setOpenIndex(null)}
        onOpenGame={openGame}
      />
    </Screen>
  );
}

function JourneyHeader({ data, onStart }: { data: RetrospectiveYearData; onStart: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const first = data.stages[0];
  const last = data.stages[data.stages.length - 1];
  const range = first && last ? `${stageMonthTag(first)} – ${stageMonthTag(last)} · ${data.stages.length} ciclos` : 'Nenhum ciclo ainda';
  const disabled = data.stages.length === 0;
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.kicker}>Retrospectiva</Text>
        <Text style={styles.title}>Mapa-Múndi {data.year}</Text>
        <Text style={styles.subtitle}>{range}</Text>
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
        <Text style={styles.journeyLabel}>Percorrer</Text>
      </Pressable>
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
      style={[styles.segment, selected && styles.segmentActive]}
    >
      <Ionicons name={icon} size={14} color={selected ? colors.violet300 : colors.zinc500} />
      <Text style={[styles.segmentLabel, selected && styles.segmentLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function KpiStrip({ data, member }: { data: RetrospectiveYearData; member: RetrospectivePersonalSummary | null }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const items: Array<{ icon: keyof typeof Ionicons.glyphMap; label: string; value: string }> = member
    ? [
        { icon: 'map-outline', label: 'Ciclos', value: String(member.totalCycles) },
        { icon: 'checkmark-done-outline', label: 'Zerados', value: String(member.finishedCount) },
        { icon: 'time-outline', label: 'Horas', value: formatHours(member.estimatedHours) },
        { icon: 'chatbubbles-outline', label: 'Comentários', value: String(member.commentsCount) },
      ]
    : [
        { icon: 'map-outline', label: 'Ciclos', value: String(data.stages.length) },
        { icon: 'checkmark-done-outline', label: 'Zeradas', value: String(data.totalFinishes) },
        { icon: 'time-outline', label: 'Horas', value: formatHours(data.totalEstimatedHours) },
        { icon: 'chatbubbles-outline', label: 'Comentários', value: String(data.totalComments) },
      ];
  return (
    <View style={styles.kpis}>
      {items.map(item => (
        <View key={item.label} style={styles.kpi} accessible accessibilityLabel={`${item.label}: ${item.value}`}>
          <Ionicons name={item.icon} size={15} color={colors.violet300} />
          <Text style={styles.kpiValue} numberOfLines={1}>{item.value}</Text>
          <Text style={styles.kpiLabel} numberOfLines={1}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  headerText: { flex: 1, gap: 2 },
  kicker: { ...typography.tiny, color: colors.violet300 },
  title: { ...typography.h1, color: colors.foreground },
  subtitle: { ...typography.small, color: colors.zinc500 },
  journeyButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 40, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.md },
  journeyLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  disabled: { opacity: 0.4 },
  segments: { flexDirection: 'row', gap: spacing.xs, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: 4, marginBottom: spacing.md },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36, borderRadius: radii.full },
  segmentActive: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.violet400 },
  segmentLabel: { ...typography.small, color: colors.zinc500 },
  segmentLabelActive: { color: colors.violet300, fontWeight: '800' },
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  block: { gap: spacing.xs, marginBottom: spacing.md },
  blockLabel: { ...typography.tiny, color: colors.zinc500 },
  kpis: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  kpi: { flex: 1, gap: 2, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, padding: spacing.sm },
  kpiValue: { ...typography.h3, color: colors.foreground },
  kpiLabel: { ...typography.tiny, color: colors.zinc500 },
}));
