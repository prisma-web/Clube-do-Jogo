import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  gameCoverUrl,
  progressStatusLabels,
  ratingCriterionLabels,
  retrospectiveRatingCriteria,
  voteChoiceLabels,
  voteReasonLabel,
  type RatingScale,
  type RetrospectivePersonalStage,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { radii, spacing, themedStyles, typography, useThemeColors, type ThemeColors } from '@/theme';
import {
  barPercent,
  firstName,
  formatScore,
  formatSignedScore,
  retrospectiveVoteEraLabels,
  stageMonthTag,
  statusIcon,
} from './retrospective-format';
import { AnimatedFill, useStepEntrance } from './retrospective-motion';

const ERA_CHOICES: Readonly<Record<RetrospectiveStage['voteEra'], readonly VoteChoice[]>> = {
  legacy: ['would_play'],
  binary: ['would_play', 'would_not_play'],
  ternary: ['would_play', 'neutral', 'would_not_play'],
};

function choiceColor(choice: VoteChoice, colors: ThemeColors): string {
  if (choice === 'would_play') return colors.supportVote;
  return choice === 'neutral' ? colors.zinc500 : colors.supportDanger;
}

export function stageSheetTitle(stage: RetrospectiveStage): string {
  return `Ciclo ${stage.index + 1} · ${stageMonthTag(stage)}`;
}

export function RetrospectiveStageView({ stages, index, member, scale, onChangeIndex, onOpenGame, onSelectMember }: {
  stages: readonly RetrospectiveStage[];
  index: number;
  member: RetrospectivePersonalSummary | null;
  scale: RatingScale;
  onChangeIndex: (index: number) => void;
  onOpenGame: (gameId: string) => void;
  onSelectMember: (memberId: string) => void;
}) {
  const styles = useStyles();
  const scrollRef = useRef<ScrollView>(null);
  const [shown, setShown] = useState<{ index: number; direction: 1 | -1 }>({ index, direction: 1 });
  if (shown.index !== index) setShown({ index, direction: index > shown.index ? 1 : -1 });
  const entering = useStepEntrance(shown.direction);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [index]);
  const stage = stages[index];
  if (!stage) return null;
  const personalStage = member?.stages.find(item => item.month === stage.month) ?? null;
  return (
    <>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        bounces
      >
        <Animated.View key={stage.month} entering={entering} style={styles.stepBody}>
          <StageHero stage={stage} scale={scale} onOpenGame={() => onOpenGame(stage.game.id)} />
          {stage.gameChange ? <GameChangeCallout previousTitle={stage.gameChange.previousTitle} /> : null}
          <VoteEraBar stage={stage} />
          {member && personalStage ? <PersonalDetails member={member} stage={personalStage} scale={scale} /> : null}
          <CriteriaBars stage={stage} personal={personalStage} scale={scale} />
          <MemberPills stage={stage} highlightId={member?.profile.id ?? null} scale={scale} onSelect={onSelectMember} />
          <TimelineCounts stage={stage} />
        </Animated.View>
      </ScrollView>
      <StageStepper index={index} total={stages.length} onChangeIndex={onChangeIndex} />
    </>
  );
}

function StageHero({ stage, scale, onOpenGame }: { stage: RetrospectiveStage; scale: RatingScale; onOpenGame: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const cover = gameCoverUrl(stage.game.image_url);
  const backdrop = stage.game.screenshot_urls?.find(url => url.trim()) ?? cover;
  return (
    <View style={styles.hero}>
      <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={8} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.heroShade]} />
      <View style={styles.heroRow}>
        <Image source={{ uri: cover }} style={styles.poster} contentFit="cover" accessibilityLabel={`Capa de ${stage.game.title}`} />
        <View style={styles.heroText}>
          <Text style={styles.heroCycle}>{stage.label}</Text>
          <Text style={styles.heroTitle} numberOfLines={2}>{stage.game.title}</Text>
          <View style={styles.heroBadges}>
            {stage.status === 'active' ? (
              <View style={styles.activeBadge}>
                <Ionicons name="radio-button-on" size={11} color={colors.emerald300} />
                <Text style={styles.activeBadgeLabel}>Ativo</Text>
              </View>
            ) : null}
            {stage.averageRating !== null ? (
              <View style={styles.scoreBadge}>
                <Ionicons name="star" size={11} color={colors.amber300} />
                <Text style={styles.scoreBadgeLabel}>{formatScore(stage.averageRating, scale)}</Text>
              </View>
            ) : null}
            <Text style={styles.heroMeta}>{stage.finishersCount}/{stage.memberCount} zeraram</Text>
          </View>
          <Pressable onPress={onOpenGame} accessibilityRole="button" accessibilityLabel={`Abrir ${stage.game.title}`} style={styles.openButton}>
            <Ionicons name="game-controller-outline" size={14} color={colors.primaryOn} />
            <Text style={styles.openButtonLabel}>Abrir jogo</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function GameChangeCallout({ previousTitle }: { previousTitle: string | null }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.callout}>
      <Ionicons name="git-branch-outline" size={18} color={colors.amber300} />
      <View style={styles.calloutText}>
        <Text style={styles.calloutTitle}>Desvio de rota</Text>
        <Text style={styles.calloutBody}>
          {previousTitle ? `O clube trocou ${previousTitle} por este jogo no meio do ciclo.` : 'O jogo do mês foi trocado durante o ciclo.'}
        </Text>
      </View>
    </View>
  );
}

function VoteEraBar({ stage }: { stage: RetrospectiveStage }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const choices = ERA_CHOICES[stage.voteEra];
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Votação</Text>
        <Text style={styles.cardMeta}>{retrospectiveVoteEraLabels[stage.voteEra]}</Text>
      </View>
      {stage.voteTotal > 0 ? (
        <>
          <View style={styles.voteTrack} accessibilityLabel={choices.map(choice => `${voteChoiceLabels[choice]}: ${stage.voteCounts[choice]}`).join(', ')}>
            <AnimatedFill percent={100} style={styles.voteBar}>
              {choices.map(choice => stage.voteCounts[choice] > 0 ? (
                <View key={choice} style={{ flex: stage.voteCounts[choice], backgroundColor: choiceColor(choice, colors) }} />
              ) : null)}
            </AnimatedFill>
          </View>
          <View style={styles.legend}>
            {choices.filter(choice => stage.voteCounts[choice] > 0).map(choice => (
              <View key={choice} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: choiceColor(choice, colors) }]} />
                <Text style={styles.legendLabel}>{voteChoiceLabels[choice]} <Text style={styles.legendCount}>{stage.voteCounts[choice]}</Text></Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <Text style={styles.muted}>Sem votos registrados neste ciclo.</Text>
      )}
      {stage.runnerUpTitle ? (
        <View style={styles.runnerUp}>
          <Ionicons name="medal-outline" size={14} color={colors.zinc400} />
          <Text style={styles.runnerUpLabel}>2º lugar na votação: <Text style={styles.strong}>{stage.runnerUpTitle}</Text></Text>
        </View>
      ) : null}
    </View>
  );
}

function PersonalDetails({ member, stage, scale }: { member: RetrospectivePersonalSummary; stage: RetrospectivePersonalStage; scale: RatingScale }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const name = member.profile.name ?? 'Membro';
  const voteLabel = stage.myVote ? voteChoiceLabels[stage.myVote] : 'Sem voto';
  const showReason = stage.myVote === 'would_not_play' && stage.myVoteReason;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{member.isSelf ? 'Sua jornada' : `Jornada de ${name}`}</Text>
        {stage.favorite ? <Ionicons name="heart" size={14} color={colors.pink400} accessibilityLabel="Favorito" /> : null}
      </View>
      <DetailRow icon={statusIcon(stage.status)} label="Status" value={progressStatusLabels[stage.status]} />
      <DetailRow
        icon="star-outline"
        label="Nota"
        value={stage.rating === null
          ? 'Sem nota'
          : `${formatScore(stage.rating, scale)}${stage.ratingDelta !== null ? ` (${formatSignedScore(stage.ratingDelta, scale)} vs clube)` : ''}`}
      />
      <DetailRow icon="checkbox-outline" label="Voto" value={showReason ? `${voteLabel} · ${voteReasonLabel(stage.myVoteReason)}` : voteLabel} />
      {member.isSelf ? (
        <DetailRow icon="lock-closed-outline" label="Anotações privadas" value={String(stage.notesCount ?? 0)} />
      ) : (
        <View style={styles.lockNotice}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.zinc500} />
          <Text style={styles.lockNoticeLabel}>As anotações privadas de {name} ficam só com {name}.</Text>
        </View>
      )}
    </View>
  );
}

function DetailRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={15} color={colors.zinc400} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function CriteriaBars({ stage, personal, scale }: { stage: RetrospectiveStage; personal: RetrospectivePersonalStage | null; scale: RatingScale }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const details = personal?.ratingDetails ?? null;
  const rows = retrospectiveRatingCriteria.filter(criterion => typeof stage.criteriaAverages[criterion] === 'number' || typeof details?.[criterion] === 'number');
  if (!rows.length) return null;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Critérios</Text>
        {details ? (
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.amber400 }]} />
              <Text style={styles.legendLabel}>Pessoal</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.violet400 }]} />
              <Text style={styles.legendLabel}>Clube</Text>
            </View>
          </View>
        ) : null}
      </View>
      {rows.map(criterion => {
        const club = stage.criteriaAverages[criterion];
        const mine = details?.[criterion] ?? undefined;
        return (
          <View key={criterion} style={styles.criterionRow}>
            <Text style={styles.criterionLabel}>{ratingCriterionLabels[criterion]}</Text>
            <View style={styles.criterionBars}>
              {mine !== undefined ? <CriterionBar value={mine} color={colors.amber400} /> : null}
              {club !== undefined ? <CriterionBar value={club} color={colors.violet400} /> : null}
            </View>
            <Text style={styles.criterionValue}>
              {[mine, club].filter((value): value is number => value !== undefined).map(value => formatScore(value, scale)).join(' / ')}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function CriterionBar({ value, color }: { value: number; color: string }) {
  const styles = useStyles();
  return (
    <View style={styles.barTrack}>
      <AnimatedFill percent={barPercent(value)} style={[styles.barFill, { backgroundColor: color }]} />
    </View>
  );
}

function MemberPills({ stage, highlightId, scale, onSelect }: {
  stage: RetrospectiveStage;
  highlightId: string | null;
  scale: RatingScale;
  onSelect: (memberId: string) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const members = [...stage.members].sort((left, right) => (right.rating ?? -1) - (left.rating ?? -1));
  if (!members.length) return null;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Membros</Text>
        <Text style={styles.cardMeta}>Toque para ver a jornada</Text>
      </View>
      <View style={styles.pills}>
        {members.map(member => {
          const name = firstName(member.profile);
          const score = member.rating !== null ? formatScore(member.rating, scale) : progressStatusLabels[member.status];
          return (
            <Pressable
              key={member.profile.id}
              onPress={() => onSelect(member.profile.id)}
              accessibilityRole="button"
              accessibilityLabel={`Ver a jornada de ${member.profile.name ?? name}: ${score}`}
              style={({ pressed }) => [styles.memberPill, member.profile.id === highlightId && styles.memberPillActive, pressed && styles.pressed]}
            >
              <Avatar uri={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} size={24} />
              <Text style={styles.memberName} numberOfLines={1}>{name}</Text>
              {member.rating !== null ? (
                <Text style={styles.memberScore}>{formatScore(member.rating, scale)}</Text>
              ) : (
                <Ionicons name={statusIcon(member.status)} size={13} color={colors.zinc500} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function TimelineCounts({ stage }: { stage: RetrospectiveStage }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.tiles}>
      <View style={styles.tile}>
        <Ionicons name="chatbubbles-outline" size={16} color={colors.sky400} />
        <Text style={styles.tileValue}>{stage.commentsCount}</Text>
        <Text style={styles.tileLabel}>Comentários</Text>
      </View>
      <View style={styles.tile}>
        <Ionicons name="happy-outline" size={16} color={colors.pink400} />
        <Text style={styles.tileValue}>{stage.reactionsCount}</Text>
        <Text style={styles.tileLabel}>Reações</Text>
      </View>
      {stage.topReaction ? (
        <View style={styles.tile}>
          <Text style={styles.tileEmoji}>{stage.topReaction.emoji}</Text>
          <Text style={styles.tileValue}>{stage.topReaction.count}</Text>
          <Text style={styles.tileLabel}>Mais usada</Text>
        </View>
      ) : null}
      {stage.reward ? (
        <View style={styles.tile}>
          <Ionicons name="trophy-outline" size={16} color={colors.amber300} />
          <Text style={styles.tileValue} numberOfLines={1}>{stage.reward.name}</Text>
          <Text style={styles.tileLabel}>Recompensa</Text>
        </View>
      ) : null}
    </View>
  );
}

function StageStepper({ index, total, onChangeIndex }: { index: number; total: number; onChangeIndex: (index: number) => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const hasPrevious = index > 0;
  const hasNext = index < total - 1;
  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={() => onChangeIndex(index - 1)}
        disabled={!hasPrevious}
        accessibilityRole="button"
        accessibilityLabel="Ciclo anterior"
        accessibilityState={{ disabled: !hasPrevious }}
        style={[styles.stepButton, !hasPrevious && styles.stepButtonDisabled]}
      >
        <Ionicons name="chevron-back" size={16} color={colors.zinc300} />
        <Text style={styles.stepLabel}>Anterior</Text>
      </Pressable>
      <Text style={styles.stepCount}>{index + 1} / {total}</Text>
      <Pressable
        onPress={() => onChangeIndex(index + 1)}
        disabled={!hasNext}
        accessibilityRole="button"
        accessibilityLabel="Próximo ciclo"
        accessibilityState={{ disabled: !hasNext }}
        style={[styles.stepButton, !hasNext && styles.stepButtonDisabled]}
      >
        <Text style={styles.stepLabel}>Próximo</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.zinc300} />
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: { padding: spacing.lg },
  stepBody: { gap: spacing.md },
  pressed: { opacity: 0.7 },
  hero: { borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.zinc900, minHeight: 168 },
  heroShade: { backgroundColor: 'rgba(0,0,0,0.6)' },
  heroRow: { flexDirection: 'row', gap: spacing.md, padding: spacing.md },
  poster: { width: 96, height: 128, borderRadius: radii.md, backgroundColor: colors.zinc800, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  heroText: { flex: 1, gap: spacing.xs, justifyContent: 'center' },
  heroCycle: { ...typography.tiny, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { ...typography.h2, color: '#ffffff' },
  heroBadges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  heroMeta: { ...typography.small, color: 'rgba(255,255,255,0.75)' },
  activeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.full, paddingHorizontal: spacing.sm, paddingVertical: 2, backgroundColor: 'rgba(16,185,129,0.25)' },
  activeBadgeLabel: { ...typography.tiny, color: colors.emerald300 },
  scoreBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.full, paddingHorizontal: spacing.sm, paddingVertical: 2, backgroundColor: 'rgba(0,0,0,0.45)' },
  scoreBadgeLabel: { ...typography.small, fontWeight: '800', color: colors.amber300 },
  openButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, marginTop: spacing.xs, borderRadius: radii.full, paddingHorizontal: spacing.md, paddingVertical: 6, backgroundColor: colors.violet600 },
  openButtonLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  callout: { flexDirection: 'row', gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, borderColor: 'rgba(251,191,36,0.35)', backgroundColor: 'rgba(251,191,36,0.08)', padding: spacing.md },
  calloutText: { flex: 1, gap: 2 },
  calloutTitle: { ...typography.h3, color: colors.amber300 },
  calloutBody: { ...typography.small, color: colors.zinc300 },
  card: { gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, padding: spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle: { ...typography.h3, color: colors.foreground },
  cardMeta: { ...typography.tiny, color: colors.zinc500 },
  muted: { ...typography.small, color: colors.zinc500 },
  strong: { fontWeight: '800', color: colors.foreground },
  voteTrack: { height: 10, borderRadius: radii.full, overflow: 'hidden', backgroundColor: colors.zinc800 },
  voteBar: { flexDirection: 'row', height: 10, gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: radii.full },
  legendCount: { fontWeight: '800', color: colors.foreground },
  legendLabel: { ...typography.small, color: colors.zinc400 },
  runnerUp: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  runnerUpLabel: { ...typography.small, color: colors.zinc400, flex: 1 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  detailLabel: { ...typography.small, color: colors.zinc400, flex: 1 },
  detailValue: { ...typography.small, color: colors.foreground, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  lockNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, padding: spacing.sm },
  lockNoticeLabel: { ...typography.small, color: colors.zinc500, flex: 1 },
  criterionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  criterionLabel: { ...typography.small, color: colors.zinc300, width: 72 },
  criterionBars: { flex: 1, gap: 3 },
  criterionValue: { ...typography.small, color: colors.zinc400, minWidth: 56, textAlign: 'right' },
  barTrack: { height: 6, borderRadius: radii.full, backgroundColor: colors.zinc800, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: radii.full },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  memberPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingLeft: 3, paddingRight: spacing.sm, paddingVertical: 3, maxWidth: 160 },
  memberPillActive: { borderColor: colors.violet400 },
  memberName: { ...typography.small, color: colors.zinc300, flexShrink: 1 },
  memberScore: { ...typography.small, color: colors.amber300, fontWeight: '800' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexGrow: 1, flexBasis: '45%', gap: 2, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.md },
  tileEmoji: { fontSize: 16 },
  tileValue: { ...typography.h3, color: colors.foreground },
  tileLabel: { ...typography.tiny, color: colors.zinc500 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.hairline },
  stepButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md },
  stepButtonDisabled: { opacity: 0.4 },
  stepLabel: { ...typography.small, color: colors.zinc300, fontWeight: '800' },
  stepCount: { ...typography.small, color: colors.zinc500 },
}));
