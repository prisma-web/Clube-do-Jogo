import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  CLUB_PROGRESS_LABELS,
  CLUB_TABS,
  clubTabLabels,
  formatDateTime,
  projectedProgress,
  rankingPlacements,
  rankingPointsUnit,
  spoilerTagLabel,
  startsPlacement,
  type ClubComment,
  type ClubTab,
} from '@clube-do-jogo/domain';
import { isClubManager } from '@clube-do-jogo/data';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/Avatar';
import { CountColumns } from '@/components/CountColumns';
import { PlacementMedal } from '@/components/PlacementMedal';
import { Sheet } from '@/components/Sheet';
import { SwipeTabs } from '@/components/SwipeTabs';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { NoClubState } from '@/features/clubs';
import { ClubShelfEntry } from '@/features/month-closing';
import { RetrospectiveHomeBanner } from '@/features/retrospective/RetrospectiveHomeBanner';
import { CycleHero, type ProgressRow } from '@/features/club/CycleHero';
import { useGameActions } from '@/features/diary/GameActions';
import { Stars } from '@/features/diary/Stars';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { useSectionTab } from '@/hooks/use-section-tab';
import { useApp } from '@/state/app-provider';
import { nextMeeting, useClubCycles, useClubMeetings } from '@/state/club-queries';
import { useGameDiary } from '@/state/diary-queries';
import { useComments } from '@/state/discussion-queries';
import { useProgress, useRanking } from '@/state/queries';
import { radii, spacing, themedStyles, typography, useThemeColors, pressedStyle } from '@/theme';

const TABS = CLUB_TABS.map(value => ({ value, label: clubTabLabels[value] }));
const ROLE_LABELS = { owner: 'Dono', admin: 'Administrador', member: 'Membro' } as const;

export default function ClubScreen() {
  const { clubId, isDemo } = useApp();
  const styles = useStyles();
  if (!clubId && !isDemo) {
    return (
      <Screen>
        <Text style={styles.pageTitle}>Clube</Text>
        <NoClubState />
      </Screen>
    );
  }
  return <ClubPage />;
}

function ClubPage() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { userId, club, clubs, isDemo, isAdmin, activeMonth, selectedMonth, setSelectedMonth } = useApp();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tab, setTab] = useSectionTab<ClubTab>('agora');

  useFocusEffect(useCallback(() => {
    if (selectedMonth !== activeMonth) setSelectedMonth(activeMonth);
  }, [activeMonth, selectedMonth, setSelectedMonth]));

  const cycles = useClubCycles();
  const cycle = useMemo(
    () => cycles.data?.cycles.find(item => item.status === 'active') ?? null,
    [cycles.data],
  );
  const game = cycle?.game ?? null;
  const pastCount = cycles.data?.cycles.filter(item => item.status === 'closed').length ?? 0;
  const progress = useProgress(game?.id ?? '');
  const diary = useGameDiary(game?.id);
  const meetings = useClubMeetings();
  const ranking = useRanking();
  const leaders = useMemo(() => {
    const items = ranking.data ?? [];
    const placements = rankingPlacements(items);
    return items.slice(0, 3).map(item => ({ ...item, rank: placements.get(item.game.id)! }));
  }, [ranking.data]);
  const comments = useComments(game?.id ?? '', activeMonth);

  const mine = projectedProgress(diary.data?.status);
  const rows: ProgressRow[] | undefined = useMemo(
    () => progress.data?.map(row => ({
      user_id: row.user_id,
      status: row.user_id === userId && mine ? mine : row.status,
      rating: row.rating,
      profile: row.profile,
    })),
    [mine, progress.data, userId],
  );

  const title = club?.name ?? (isDemo ? 'Clube demonstração' : 'Clube');

  function panel(current: ClubTab) {
    if (current === 'agora') return (
      <View style={styles.panel}>
        <RetrospectiveHomeBanner />

        {cycles.isLoading ? (
          <View style={styles.heroPlaceholder}><LoadingState label="Carregando o clube…" /></View>
        ) : cycles.isError ? (
          <ErrorState message={cycles.error.message} onRetry={() => void cycles.refetch()} />
        ) : game && cycle ? (
          <CycleHero
            game={game}
            cycle={cycle}
            rows={rows}
            onPressProgress={() => setTab('membros')}
            actions={<CycleActions game={game} />}
          />
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{isAdmin ? 'Escolha o primeiro jogo do clube' : 'O clube ainda não começou'}</Text>
            <Text style={styles.muted}>
              {isAdmin
                ? 'Abra um jogo no Explorar e defina-o como jogo do clube pelo menu “…” da ficha.'
                : 'Quando um administrador escolher o primeiro jogo, ele aparece aqui.'}
            </Text>
          </View>
        )}

        <MeetingCard meeting={nextMeeting(meetings.data)} />

        {game ? (
          <Section title="Conversa" onPress={() => router.push('/(app)/clube/conversa')}>
            <ConversationPreview comments={comments.data} loading={comments.isLoading} />
            <Pressable
              onPress={() => router.push('/(app)/clube/conversa')}
              accessibilityRole="button"
              style={pressedStyle(styles.composeFake)}
            >
              <Text style={styles.composeFakeText}>Escrever…</Text>
              <Ionicons name="send" size={16} color={colors.zinc500} />
            </Pressable>
          </Section>
        ) : null}
      </View>
    );
    if (current === 'votacao') return (
      <Section title="Votação do próximo jogo" onPress={() => router.push('/(app)/clube/votacao')}>
        {ranking.data?.length ? (
          <>
            {leaders.map((item, index) => (
              <Pressable
                key={item.game.id}
                onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
                accessibilityRole="button"
                style={pressedStyle(styles.row, index > 0 && styles.separated)}
              >
                <PlacementMedal size={32} value={item.rank} hidden={!startsPlacement(leaders, index)} />
                <Text style={styles.rowTitle} numberOfLines={1}>{item.game.title}</Text>
                <Text style={styles.rowMeta}>{item.totalPoints} {rankingPointsUnit(item.totalPoints)}</Text>
              </Pressable>
            ))}
            <Text style={styles.footnote}>
              {(() => {
                const marked = ranking.data.filter(item => item.myChoice === 'would_play').length;
                return marked ? `Você marcou Jogaria em ${marked} ${marked === 1 ? 'jogo' : 'jogos'}` : 'Você ainda não votou';
              })()}
            </Text>
          </>
        ) : ranking.isLoading ? (
          <LoadingState label="Carregando votação…" />
        ) : (
          <Text style={styles.muted}>Nenhum jogo na votação ainda.</Text>
        )}
        <Pressable onPress={() => router.push('/(app)/clube/votacao')} accessibilityRole="button" style={pressedStyle(styles.cta)}>
          <Text style={styles.ctaLabel}>Votar</Text>
        </Pressable>
      </Section>
    );
    if (current === 'membros') return (
      <Section title="Progresso do clube">
        {rows?.length ? (
          <>
            {rows.map((row, index) => (
              <Pressable
                key={row.user_id}
                onPress={() => router.push({ pathname: '/(app)/perfil/[id]', params: { id: row.user_id } })}
                accessibilityRole="button"
                accessibilityLabel={`${row.profile?.name || 'Membro'}, ${CLUB_PROGRESS_LABELS[row.status]}`}
                style={pressedStyle(styles.row, index > 0 && styles.separated)}
              >
                <Avatar uri={row.profile?.avatar_url} crop={row.profile?.avatar_crop as never} name={row.profile?.name} size={32} />
                <Text style={styles.rowTitle} numberOfLines={1}>{row.profile?.name || 'Membro'}</Text>
                {row.rating ? <Stars rating={Math.max(1, Math.round(Number(row.rating)))} size={11} /> : null}
                <ProgressLabel status={row.status} />
              </Pressable>
            ))}
          </>
        ) : progress.isLoading ? (
          <LoadingState label="Carregando progresso…" />
        ) : progress.isError ? (
          <ErrorState message={progress.error.message} onRetry={() => void progress.refetch()} />
        ) : (
          <Text style={styles.muted}>Ninguém registrou o jogo ainda.</Text>
        )}
      </Section>
    );
    return (
      <View style={styles.panel}>
        <ClubShelfEntry />

        <Section title="Mais">
          <MoreRow icon="time-outline" label="Ciclos anteriores" value={pastCount ? String(pastCount) : undefined} onPress={() => router.push('/(app)/clube/ciclos')} />
          {isAdmin ? (
            <MoreRow icon="settings-outline" label="Ajustes do clube" onPress={() => router.push({ pathname: '/(app)/configuracoes', params: { aba: 'clube' } })} separated />
          ) : null}
        </Section>
      </View>
    );
  }

  return (
    <>
      <Screen key={club?.id} contentContainerStyle={styles.scroll}>
        <Pressable
          onPress={() => setPickerOpen(true)}
          disabled={isDemo || clubs.length === 0}
          accessibilityRole="button"
          accessibilityLabel={`${title}. Trocar de clube`}
          style={pressedStyle(styles.titleMenu)}
        >
          <Text style={styles.pageTitle} numberOfLines={1}>{title}</Text>
          {!isDemo && clubs.length ? <Ionicons name="chevron-down" size={20} color={colors.zinc400} /> : null}
        </Pressable>

        <View style={styles.tabs}>
          <SwipeTabs options={TABS} value={tab} onChange={setTab} accessibilityLabel="Seções do clube" style={styles.panels}>
            {panel}
          </SwipeTabs>
        </View>
      </Screen>

      <Sheet visible={pickerOpen} title="Clubes" onClose={() => setPickerOpen(false)}>
        <ClubPicker onDone={() => setPickerOpen(false)} />
      </Sheet>
    </>
  );
}

function CycleActions({ game }: { game: { id: string; title: string; image_url: string | null; release_year?: number | null; platforms?: string[] | null } }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const actions = useGameActions();
  const diary = useGameDiary(game.id);
  const status = diary.data?.status ?? null;
  const meta = gameStatusMeta(colors);
  return (
    <View style={styles.heroActions}>
      <Pressable onPress={() => actions.openLog(game)} accessibilityRole="button" style={pressedStyle(styles.primary)}>
        <Ionicons name="create-outline" size={18} color={colors.primaryOn} />
        <Text style={styles.primaryLabel}>Registrar</Text>
      </Pressable>
      <Pressable
        onPress={() => actions.openStatus(game)}
        accessibilityRole="button"
        accessibilityLabel={`Status: ${status ? meta[status].label : 'definir'}`}
        style={pressedStyle(styles.secondary)}
      >
        <Ionicons name={status ? meta[status].icon : 'ellipse-outline'} size={16} color={status ? meta[status].color : colors.zinc300} />
        <Text style={styles.secondaryLabel} numberOfLines={1}>{status ? meta[status].label : 'Status'}</Text>
      </Pressable>
      <Pressable
        onPress={() => router.push({ pathname: '/(app)/anotacoes/[id]', params: { id: game.id, title: game.title } })}
        accessibilityRole="button"
        accessibilityLabel="Suas anotações"
        style={pressedStyle(styles.round)}
      >
        <Ionicons name="document-text-outline" size={18} color={colors.zinc300} />
      </Pressable>
    </View>
  );
}

function ProgressLabel({ status }: { status: ProgressRow['status'] }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const color = status === 'finished' ? colors.emerald400 : status === 'started' ? colors.sky400 : colors.zinc500;
  return <Text style={[styles.progressLabel, { color }]}>{CLUB_PROGRESS_LABELS[status]}</Text>;
}

function MeetingCard({ meeting }: { meeting: ReturnType<typeof nextMeeting> }) {
  const colors = useThemeColors();
  const styles = useStyles();
  if (!meeting) return null;
  const when = meeting.starts_at ? formatDateTime(meeting.starts_at) : 'Data em votação';
  return (
    <Section title="Próximo encontro">
      <View style={styles.row}>
        <Ionicons name={meeting.mode === 'online' ? 'videocam-outline' : 'location-outline'} size={20} color={colors.violet300} />
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={1}>{meeting.label || meeting.title || 'Encontro'}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{[when, meeting.location_name].filter(Boolean).join(' · ')}</Text>
        </View>
        {meeting.counts?.going ? <CountColumns counts={[{ key: 'going', value: String(meeting.counts.going), label: meeting.counts.going === 1 ? 'vai' : 'vão' }]} style={styles.going} /> : null}
      </View>
    </Section>
  );
}

function ConversationPreview({ comments, loading }: { comments: ClubComment[] | undefined; loading: boolean }) {
  const styles = useStyles();
  if (loading && !comments) return <LoadingState label="Carregando conversa…" />;
  const latest = [...(comments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3).reverse();
  if (!latest.length) return <Text style={styles.muted}>Ninguém escreveu ainda.</Text>;
  return (
    <View style={styles.messages}>
      {latest.map(comment => (
        <View key={comment.id} style={styles.message}>
          <Avatar uri={comment.profile?.avatar_url} crop={comment.profile?.avatar_crop} name={comment.profile?.name} size={28} />
          <View style={styles.messageBubble}>
            <Text style={styles.messageAuthor} numberOfLines={1}>{comment.profile?.name || 'Membro'}</Text>
            <Text style={styles.messageBody} numberOfLines={2}>{comment.spoiler ? spoilerTagLabel(comment.spoiler.hint) : comment.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Section({ title, onPress, children }: { title: string; onPress?: () => void; children: React.ReactNode }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'header'} style={pressedStyle(styles.sectionHeader)}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.zinc500} /> : null}
      </Pressable>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function MoreRow({ icon, label, value, onPress, separated }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value?: string;
  onPress: () => void;
  separated?: boolean;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={pressedStyle(styles.row, separated && styles.separated)}>
      <Ionicons name={icon} size={20} color={colors.zinc300} />
      <Text style={styles.rowTitle}>{label}</Text>
      {value ? <Text style={styles.rowMeta}>{value}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
    </Pressable>
  );
}

function ClubPicker({ onDone }: { onDone: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { clubs, clubId, selectClub } = useApp();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <ScrollView contentContainerStyle={styles.pickerList}>
      {clubs.map(item => {
        const selected = item.id === clubId;
        return (
          <Pressable
            key={item.id}
            onPress={() => {
              if (selected) return onDone();
              setPending(item.id);
              setError(null);
              void selectClub(item.id)
                .then(onDone)
                .catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível trocar de clube.'))
                .finally(() => setPending(null));
            }}
            disabled={Boolean(pending)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={pressedStyle(styles.pickerRow)}
          >
            <View style={styles.monogram}><Text style={styles.monogramText}>{item.name.slice(0, 2).toUpperCase()}</Text></View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.rowMeta}>{pending === item.id ? 'Abrindo…' : isClubManager(item.role) ? ROLE_LABELS[item.role] : ROLE_LABELS.member}</Text>
            </View>
            {selected ? <Ionicons name="checkmark" size={20} color={colors.violet300} /> : null}
          </Pressable>
        );
      })}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}

const useStyles = themedStyles(colors => ({
  scroll: { paddingTop: spacing.md, gap: spacing.lg },
  tabs: { flexGrow: 1 },
  panels: { marginTop: spacing.lg },
  panel: { gap: spacing.xl },
  flex: { flex: 1, minWidth: 0 },
  titleMenu: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44 },
  pageTitle: { ...typography.h1, color: colors.foreground, flexShrink: 1 },
  heroPlaceholder: { minHeight: 320, justifyContent: 'center' },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  sectionTitle: { ...typography.h3, fontSize: 18, color: colors.foreground },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.md, gap: spacing.sm },
  cardTitle: { ...typography.h3, color: colors.foreground },
  muted: { fontSize: 14, color: colors.zinc500 },
  footnote: { fontSize: 13, color: colors.zinc400 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: spacing.sm },
  going: { width: 44 },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  rowMeta: { fontSize: 13, color: colors.zinc400 },
  progressLabel: { fontSize: 13, fontWeight: '700' },
  cta: { height: 42, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceDeep, marginTop: spacing.xs },
  ctaLabel: { fontSize: 15, fontWeight: '800', color: colors.violet300 },
  messages: { gap: spacing.md },
  message: { flexDirection: 'row', gap: spacing.sm },
  messageBubble: {
    flexShrink: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.bubble,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  messageAuthor: { fontSize: 13, fontWeight: '700', color: colors.zinc300 },
  messageBody: { fontSize: 14, color: colors.foreground, marginTop: 1 },
  composeFake: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 42, borderRadius: radii.full, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceDeep, marginTop: spacing.xs },
  composeFakeText: { fontSize: 14, color: colors.zinc500 },
  heroActions: { flexDirection: 'row', gap: spacing.sm },
  primary: { flex: 1, height: 46, borderRadius: radii.full, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.violet500 },
  primaryLabel: { fontSize: 15, fontWeight: '800', color: colors.primaryOn },
  secondary: { flexShrink: 1, height: 46, borderRadius: radii.full, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceDeep, borderWidth: 1, borderColor: colors.hairline },
  secondaryLabel: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  round: { width: 46, height: 46, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceDeep, borderWidth: 1, borderColor: colors.hairline },
  pickerList: { padding: spacing.sm },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md },
  monogram: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet500 },
  monogramText: { fontSize: 14, fontWeight: '900', color: colors.primaryOn },
  error: { color: colors.red300, fontSize: 13, padding: spacing.md },
}));
