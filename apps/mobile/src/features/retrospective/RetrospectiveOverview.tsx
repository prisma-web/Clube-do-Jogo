import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  formatRating,
  formatMonth,
  gameCoverUrl,
  progressStatusLabels,
  ratingCriterionLabels,
  retrospectiveAffinityRoleLabels,
  retrospectiveHighlightLabels,
  retrospectiveRatingCriteria,
  voteChoiceLabels,
  voteChoices,
  type Profile,
  type RatingScale,
  type RetrospectiveAffinity,
  type RetrospectiveClubComparison,
  type RetrospectiveComparisonTarget,
  type RetrospectiveMemberComparison,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { GameInfoButton } from '@/components/GameCoverImage';
import { voteChoiceIcon } from '@/components/vote-choice-options';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import {
  barPercent,
  firstName,
  formatAverage,
  formatHours,
  formatRank,
  formatScore,
  formatSignedScore,
  type RetrospectiveAffinityContext,
} from './retrospective-format';
import { AnimatedFill, AnimatedPressable, useStaggeredEntrance } from './retrospective-motion';


export type RetrospectiveResolvedComparison =
  | { kind: 'none' }
  | { kind: 'club'; club: RetrospectiveClubComparison }
  | { kind: 'member'; compare: RetrospectivePersonalSummary; comparison: RetrospectiveMemberComparison };

export function MemberSelector({ members, selectedId, onSelect, leading, excludeId }: {
  members: readonly Profile[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  leading?: { label: string; icon: keyof typeof Ionicons.glyphMap };
  excludeId?: string | null;
}) {
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.selector}>
      {leading ? <IconPill label={leading.label} icon={leading.icon} selected={selectedId === null} onPress={() => onSelect(null)} /> : null}
      {members.filter(member => member.id !== excludeId).map(member => (
        <MemberPill key={member.id} member={member} selected={member.id === selectedId} onPress={() => onSelect(member.id)} />
      ))}
    </ScrollView>
  );
}

export function CompareSelector({ members, target, excludeId, onChange }: {
  members: readonly Profile[];
  target: RetrospectiveComparisonTarget;
  excludeId: string | null;
  onChange: (target: RetrospectiveComparisonTarget) => void;
}) {
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.selector}>
      <IconPill label="Ninguém" icon="remove-circle-outline" selected={target.kind === 'none'} onPress={() => onChange({ kind: 'none' })} />
      <IconPill label="Média do clube" icon="earth-outline" selected={target.kind === 'club'} highlight onPress={() => onChange({ kind: 'club' })} />
      {members.filter(member => member.id !== excludeId).map(member => (
        <MemberPill
          key={member.id}
          member={member}
          selected={target.kind === 'member' && target.memberId === member.id}
          onPress={() => onChange({ kind: 'member', memberId: member.id })}
        />
      ))}
    </ScrollView>
  );
}

function IconPill({ label, icon, selected, highlight = false, onPress }: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  selected: boolean;
  highlight?: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[styles.selectorPill, highlight && styles.selectorPillHighlight, selected && styles.selectorPillActive]}
    >
      <View style={[styles.selectorIcon, highlight && styles.selectorIconHighlight]}>
        <Ionicons name={icon} size={14} color={highlight ? colors.sky400 : colors.violet300} />
      </View>
      <Text style={[styles.selectorLabel, highlight && styles.selectorLabelHighlight, selected && styles.selectorLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function MemberPill({ member, selected, onPress }: { member: Profile; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={member.name ?? 'Membro'}
      accessibilityState={{ selected }}
      style={[styles.selectorPill, selected && styles.selectorPillActive]}
    >
      <Avatar uri={member.avatar_url} crop={member.avatar_crop} name={member.name} size={26} />
      <Text style={[styles.selectorLabel, selected && styles.selectorLabelActive]} numberOfLines={1}>{firstName(member)}</Text>
    </Pressable>
  );
}

function OverviewCard({ icon, title, index, children }: { icon: keyof typeof Ionicons.glyphMap; title: string; index: number; children: ReactNode }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const entering = useStaggeredEntrance(index);
  return (
    <Animated.View entering={entering} style={styles.card}>
      <View style={styles.cardHeader}>
        <Ionicons name={icon} size={16} color={colors.violet300} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {children}
    </Animated.View>
  );
}

function GameCompareRow({ month, gameId, title, coverUrl, left, right, delta, onPress }: {
  month: string;
  gameId: string;
  title: string;
  coverUrl: string | null;
  left: string;
  right: string;
  delta: string | null;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const monthLabel = formatMonth(month, { includeYear: false });
  return (
    <View style={styles.row}>
      <AnimatedPressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${monthLabel}. ${left}. ${right}${delta ? `. Diferença ${delta}` : ''}. Abrir o ciclo`}
        style={styles.rowPress}
      >
        <Image source={{ uri: gameCoverUrl(coverUrl) }} style={styles.thumbSmall} contentFit="cover" accessible={false} />
        <View style={styles.rowText}>
          <Text style={styles.rowKicker}>{monthLabel}</Text>
          <Text style={styles.rowTitleSmall} numberOfLines={1}>{title}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{left}</Text>
          <Text style={styles.rowMetaCompare} numberOfLines={1}>{right}</Text>
        </View>
        {delta ? <Text style={styles.delta}>{delta}</Text> : null}
        <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
      </AnimatedPressable>
      <GameInfoButton game={{ id: gameId, title }} />
    </View>
  );
}

export function ClubOverview({ data, scale, onOpenMonth }: { data: RetrospectiveYearData; scale: RatingScale; onOpenMonth: (month: string) => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const gameIdByMonth = new Map(data.stages.map(stage => [stage.month, stage.game.id]));
  return (
    <>
      {data.highlights.length ? (
        <OverviewCard icon="trophy-outline" title="Destaques do ano" index={0}>
          {data.highlights.map(highlight => {
            const gameId = gameIdByMonth.get(highlight.month);
            return (
              <View key={`${highlight.kind}-${highlight.month}`} style={styles.row}>
                <AnimatedPressable
                  onPress={() => onOpenMonth(highlight.month)}
                  accessibilityRole="button"
                  accessibilityLabel={`${retrospectiveHighlightLabels[highlight.kind]}: ${highlight.gameTitle}`}
                  style={styles.rowPress}
                >
                  <Image source={{ uri: gameCoverUrl(highlight.coverUrl) }} style={styles.thumb} contentFit="cover" accessible={false} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowKicker}>{retrospectiveHighlightLabels[highlight.kind]}</Text>
                    <Text style={styles.rowTitle} numberOfLines={1}>{highlight.gameTitle}</Text>
                    <Text style={styles.rowMeta} numberOfLines={2}>{highlight.valueLabel} · {highlight.detail}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
                </AnimatedPressable>
                {gameId ? <GameInfoButton game={{ id: gameId, title: highlight.gameTitle }} /> : null}
              </View>
            );
          })}
        </OverviewCard>
      ) : null}
      {data.criteriaLeaders.length ? (
        <OverviewCard icon="podium-outline" title="Melhor em cada critério" index={1}>
          {data.criteriaLeaders.map(leader => (
            <Pressable
              key={leader.criterion}
              onPress={() => onOpenMonth(leader.month)}
              accessibilityRole="button"
              accessibilityLabel={`${ratingCriterionLabels[leader.criterion]}: ${leader.gameTitle}`}
              style={({ pressed }) => [styles.leaderRow, pressed && styles.pressed]}
            >
              <Text style={styles.leaderCriterion}>{ratingCriterionLabels[leader.criterion]}</Text>
              <Text style={styles.leaderGame} numberOfLines={1}>{leader.gameTitle}</Text>
              <Text style={styles.score}>{formatScore(leader.average, scale)}</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.zinc600} />
            </Pressable>
          ))}
        </OverviewCard>
      ) : null}
    </>
  );
}

function AffinityRow({ label, affinity, icon, onPress }: {
  label: string;
  affinity: RetrospectiveAffinity;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <AnimatedPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${affinity.profile.name ?? 'Membro'}, ${affinity.affinityPercent}% de afinidade. Ver jogos em comum`}
      style={styles.row}
    >
      <Avatar uri={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} size={36} />
      <View style={styles.rowText}>
        <View style={styles.inline}>
          <Ionicons name={icon} size={12} color={colors.zinc400} />
          <Text style={styles.rowKicker}>{label}</Text>
        </View>
        <Text style={styles.rowTitle} numberOfLines={1}>{affinity.profile.name ?? 'Membro'}</Text>
        <Text style={styles.rowMeta}>{affinity.commonGames} jogos em comum · toque para ver</Text>
      </View>
      <Text style={styles.percent}>{affinity.affinityPercent}%</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
    </AnimatedPressable>
  );
}

function CompareCell({ value, extra, tone = 'plain' }: { value: string; extra?: string | null; tone?: 'plain' | 'club' }) {
  const styles = useStyles();
  return (
    <View style={styles.compareCell}>
      <Text style={[styles.compareValue, tone === 'club' && styles.compareValueClub]}>{value}</Text>
      {extra ? <Text style={styles.compareExtra}>{extra}</Text> : null}
    </View>
  );
}

function CompareRows({ rows }: { rows: ReadonlyArray<{ label: string; left: string; leftExtra?: string | null; right: string; rightTone?: 'plain' | 'club' }> }) {
  const styles = useStyles();
  return rows.map(row => (
    <View key={row.label} style={styles.compareRow} accessible accessibilityLabel={`${row.label}: ${row.left}${row.leftExtra ? ` (${row.leftExtra})` : ''} contra ${row.right}`}>
      <Text style={[styles.compareCell, styles.compareLabel]}>{row.label}</Text>
      <CompareCell value={row.left} extra={row.leftExtra} />
      <CompareCell value={row.right} tone={row.rightTone} />
    </View>
  ));
}

function ClubCompareCard({ member, club, scale, onOpenMonth }: {
  member: RetrospectivePersonalSummary;
  club: RetrospectiveClubComparison;
  scale: RatingScale;
  onOpenMonth: (month: string) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const subject = member.isSelf ? 'Você' : firstName(member.profile);
  const criteria = retrospectiveRatingCriteria.filter(criterion => member.criteriaAverages[criterion] !== undefined || club.clubCriteriaAverages[criterion] !== undefined);
  return (
    <>
      <OverviewCard icon="earth-outline" title={`${subject} vs Média do clube`} index={0}>
        <View style={styles.compareHeader}>
          <View style={styles.compareCell} />
          <View style={styles.compareCell}>
            <Avatar uri={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} size={24} />
          </View>
          <View style={styles.compareCell}>
            <View style={styles.clubMark}>
              <Ionicons name="earth-outline" size={14} color={colors.sky400} />
            </View>
          </View>
        </View>
        <CompareRows
          rows={[
            { label: 'Zerados', left: String(member.finishedCount), leftExtra: formatRank(club.finishesRank, club.memberCount), right: formatAverage(club.clubAvgFinished), rightTone: 'club' },
            {
              label: 'Nota média',
              left: member.averageRating === null ? '–' : formatScore(member.averageRating, scale),
              leftExtra: club.ratingDelta === null ? null : formatSignedScore(club.ratingDelta, scale),
              right: club.clubAverageRating === null ? '–' : formatScore(club.clubAverageRating, scale),
              rightTone: 'club',
            },
            { label: 'Horas estimadas', left: formatHours(member.estimatedHours), right: formatHours(club.clubAvgHours), rightTone: 'club' },
            { label: 'Comentários', left: String(member.commentsCount), right: formatAverage(club.clubAvgComments), rightTone: 'club' },
          ]}
        />
        <Text style={styles.rowMeta}>A média do clube divide o total do ano pelos {club.memberCount} membros.</Text>
      </OverviewCard>
      {criteria.length ? (
        <OverviewCard icon="options-outline" title="Critérios: você e o clube" index={1}>
          <View style={styles.legend}>
            <LegendDot color={colors.amber400} label={subject} />
            <LegendDot color={colors.sky400} label="Média do clube" />
          </View>
          {criteria.map(criterion => {
            const mine = member.criteriaAverages[criterion];
            const theirs = club.clubCriteriaAverages[criterion];
            return (
              <View key={criterion} style={styles.criterionRow}>
                <Text style={styles.criterionLabel}>{ratingCriterionLabels[criterion]}</Text>
                <View style={styles.criterionBars}>
                  <Bar value={mine} color={colors.amber400} />
                  <Bar value={theirs} color={colors.sky400} />
                </View>
                <Text style={styles.criterionValue}>
                  {mine === undefined ? '–' : formatScore(mine, scale)} / {theirs === undefined ? '–' : formatScore(theirs, scale)}
                </Text>
              </View>
            );
          })}
        </OverviewCard>
      ) : null}
      {club.stageComparisons.length ? (
        <OverviewCard icon="list-outline" title="Jogo a jogo" index={2}>
          {club.stageComparisons.map(stage => (
            <GameCompareRow
              key={stage.month}
              month={stage.month}
              gameId={stage.gameId}
              title={stage.gameTitle}
              coverUrl={stage.coverUrl}
              left={`${subject}: ${progressStatusLabels[stage.myStatus]}${stage.myRating !== null ? ` · ${formatRating(stage.myRating, scale)}` : ''}`}
              right={`Clube: ${stage.clubAverageRating !== null ? `${formatScore(stage.clubAverageRating, scale)} · ` : ''}${stage.clubFinishersCount}/${stage.clubMemberCount} zeraram`}
              delta={stage.ratingDelta === null ? null : formatSignedScore(stage.ratingDelta, scale)}
              onPress={() => onOpenMonth(stage.month)}
            />
          ))}
        </OverviewCard>
      ) : null}
    </>
  );
}

function MemberCompareCard({ member, compare, comparison, scale, onOpenMonth, onOpenAffinity }: {
  member: RetrospectivePersonalSummary;
  compare: RetrospectivePersonalSummary;
  comparison: RetrospectiveMemberComparison;
  scale: RatingScale;
  onOpenMonth: (month: string) => void;
  onOpenAffinity: (role: RetrospectiveAffinityContext, affinity: RetrospectiveAffinity) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { affinity } = comparison;
  const leftName = member.isSelf ? 'Você' : firstName(member.profile);
  const rightName = firstName(compare.profile);
  return (
    <>
      <OverviewCard icon="git-compare-outline" title={`${leftName} e ${rightName}`} index={0}>
        {affinity ? (
          <AnimatedPressable
            onPress={() => onOpenAffinity('compare', affinity)}
            accessibilityRole="button"
            accessibilityLabel={`Afinidade de ${affinity.affinityPercent}% em ${affinity.commonGames} jogos. Ver jogos em comum`}
            style={styles.affinityBox}
          >
            <View style={styles.affinityTop}>
              <Text style={styles.percent}>{affinity.affinityPercent}%</Text>
              <View style={styles.rowText}>
                <Text style={styles.rowTitleSmall}>de afinidade nas notas</Text>
                <Text style={styles.rowMeta}>Quanto as notas batem nos {affinity.commonGames} jogos que os dois avaliaram.</Text>
              </View>
            </View>
            <View style={styles.track}>
              <AnimatedFill percent={affinity.affinityPercent} style={[styles.fill, { backgroundColor: colors.violet400 }]} />
            </View>
            <View style={styles.inline}>
              <Text style={styles.link}>Ver jogos em comum</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.violet300} />
            </View>
          </AnimatedPressable>
        ) : (
          <Text style={styles.rowMeta}>Ainda não há jogos suficientes avaliados pelos dois para medir a afinidade.</Text>
        )}
        <View style={styles.compareHeader}>
          <View style={styles.compareCell} />
          <View style={styles.compareCell}>
            <Avatar uri={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} size={24} />
          </View>
          <View style={styles.compareCell}>
            <Avatar uri={compare.profile.avatar_url} crop={compare.profile.avatar_crop} name={compare.profile.name} size={24} />
          </View>
        </View>
        <CompareRows
          rows={[
            { label: 'Zerados', left: String(member.finishedCount), right: String(compare.finishedCount) },
            { label: 'Nota média', left: member.averageRating === null ? '–' : formatScore(member.averageRating, scale), right: compare.averageRating === null ? '–' : formatScore(compare.averageRating, scale) },
            { label: 'Horas estimadas', left: formatHours(member.estimatedHours), right: formatHours(compare.estimatedHours) },
            { label: 'Comentários', left: String(member.commentsCount), right: String(compare.commentsCount) },
            { label: 'Favoritos', left: String(member.favoritesCount), right: String(compare.favoritesCount) },
          ]}
        />
        <View style={styles.sharedCounts}>
          {[
            { label: `Só ${member.isSelf ? 'você' : leftName}`, value: comparison.leftOnlyFinishedCount },
            { label: 'Zeraram juntos', value: comparison.bothFinishedCount },
            { label: `Só ${rightName}`, value: comparison.rightOnlyFinishedCount },
          ].map(item => (
            <View key={item.label} style={styles.sharedCount}>
              <Text style={styles.sharedCountValue}>{item.value}</Text>
              <Text style={styles.sharedCountLabel} numberOfLines={1}>{item.label}</Text>
            </View>
          ))}
        </View>
      </OverviewCard>
      {comparison.stageComparisons.length ? (
        <OverviewCard icon="list-outline" title="Jogo a jogo" index={1}>
          {comparison.stageComparisons.map(stage => (
            <GameCompareRow
              key={stage.month}
              month={stage.month}
              gameId={stage.gameId}
              title={stage.gameTitle}
              coverUrl={stage.coverUrl}
              left={`${leftName}: ${progressStatusLabels[stage.leftStatus]}${stage.leftRating !== null ? ` · ${formatRating(stage.leftRating, scale)}` : ''}`}
              right={`${rightName}: ${progressStatusLabels[stage.rightStatus]}${stage.rightRating !== null ? ` · ${formatRating(stage.rightRating, scale)}` : ''}`}
              delta={stage.ratingDelta === null ? null : formatSignedScore(stage.ratingDelta, scale)}
              onPress={() => onOpenMonth(stage.month)}
            />
          ))}
        </OverviewCard>
      ) : null}
    </>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.inline}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.rowMeta}>{label}</Text>
    </View>
  );
}

function Bar({ value, color }: { value: number | undefined; color: string }) {
  const styles = useStyles();
  return (
    <View style={styles.barTrack}>
      {value !== undefined ? <AnimatedFill percent={barPercent(value)} style={[styles.barFill, { backgroundColor: color }]} /> : null}
    </View>
  );
}

function PrivateCard({ member }: { member: RetrospectivePersonalSummary }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const name = member.profile.name ?? 'este membro';
  if (!member.isSelf) {
    return (
      <View style={[styles.card, styles.privateCard]}>
        <View style={styles.cardHeader}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.zinc500} />
          <Text style={styles.cardTitle}>Área privada</Text>
        </View>
        <Text style={styles.rowMeta}>Anotações privadas e recompensas desbloqueadas de {name} só aparecem para {name}.</Text>
      </View>
    );
  }
  const rewards = member.privateRewardsUnlocked ?? [];
  return (
    <View style={[styles.card, styles.privateCard]}>
      <View style={styles.cardHeader}>
        <Ionicons name="lock-closed-outline" size={16} color={colors.violet300} />
        <Text style={styles.cardTitle}>Só você vê isto</Text>
      </View>
      <View style={styles.privateRow}>
        <Text style={styles.leaderGame}>Anotações privadas</Text>
        <Text style={styles.score}>{member.privateNotesCount ?? 0}</Text>
      </View>
      <View style={styles.privateRow}>
        <Text style={styles.leaderGame}>Recompensas</Text>
        <Text style={styles.score}>{rewards.length}</Text>
      </View>
      {rewards.map(reward => (
        <View key={reward.id} style={styles.inline}>
          <Ionicons name="trophy-outline" size={13} color={colors.amber300} />
          <Text style={styles.rowMeta}>{reward.name} · {formatMonth(reward.club_month, { includeYear: false })}</Text>
        </View>
      ))}
    </View>
  );
}

export function PersonalOverview({ member, comparison, scale, onOpenMonth, onOpenAffinity }: {
  member: RetrospectivePersonalSummary;
  comparison: RetrospectiveResolvedComparison;
  scale: RatingScale;
  onOpenMonth: (month: string) => void;
  onOpenAffinity: (role: RetrospectiveAffinityContext, affinity: RetrospectiveAffinity) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const outlier = member.biggestOutlier;
  const outlierEntering = useStaggeredEntrance(4);
  return (
    <>
      {comparison.kind === 'club' ? <ClubCompareCard member={member} club={comparison.club} scale={scale} onOpenMonth={onOpenMonth} /> : null}
      {comparison.kind === 'member' ? (
        <MemberCompareCard
          member={member}
          compare={comparison.compare}
          comparison={comparison.comparison}
          scale={scale}
          onOpenMonth={onOpenMonth}
          onOpenAffinity={onOpenAffinity}
        />
      ) : null}
      {member.tasteTwin || member.tasteNemesis ? (
        <OverviewCard icon="people-outline" title="Afinidade nas notas" index={2}>
          {member.tasteTwin ? (
            <AffinityRow label={retrospectiveAffinityRoleLabels.closest} icon="heart-outline" affinity={member.tasteTwin} onPress={() => member.tasteTwin && onOpenAffinity('closest', member.tasteTwin)} />
          ) : null}
          {member.tasteNemesis ? (
            <AffinityRow label={retrospectiveAffinityRoleLabels.furthest} icon="swap-vertical-outline" affinity={member.tasteNemesis} onPress={() => member.tasteNemesis && onOpenAffinity('furthest', member.tasteNemesis)} />
          ) : null}
        </OverviewCard>
      ) : null}
      <OverviewCard icon="checkbox-outline" title="Resumo de votos" index={3}>
        <View style={styles.voteGrid}>
          {voteChoices.map(choice => (
            <View key={choice} style={styles.voteCell}>
              <Ionicons name={voteChoiceIcon(choice)} size={16} color={colors.zinc400} />
              <Text style={styles.voteValue}>{member.voteCounts[choice]}</Text>
              <Text style={styles.voteLabel}>{voteChoiceLabels[choice]}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.rowMeta}>
          Topou {member.votedWinnerCount} dos {member.totalCycles} jogos do mês · maior sequência de zeradas: {member.longestStreak}
        </Text>
      </OverviewCard>
      {outlier ? (
        <AnimatedPressable
          entering={outlierEntering}
          onPress={() => onOpenMonth(outlier.month)}
          accessibilityRole="button"
          accessibilityLabel={`Onde mais discordou do clube: ${outlier.gameTitle}`}
          style={styles.card}
        >
          <View style={styles.cardHeader}>
            <Ionicons name="pulse-outline" size={16} color={colors.violet300} />
            <Text style={styles.cardTitle}>Onde mais discordou do clube</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.zinc600} style={styles.cardChevron} />
          </View>
          <Text style={styles.rowTitle}>{outlier.gameTitle}</Text>
          <Text style={styles.rowMeta}>
            Nota {formatRating(outlier.myRating, scale)} contra {formatScore(outlier.clubAverage, scale)} do clube ({formatSignedScore(outlier.delta, scale)})
          </Text>
        </AnimatedPressable>
      ) : null}
      {member.gotyPersonalPicks.length ? (
        <OverviewCard icon="ribbon-outline" title="Escolhas no GOTY" index={5}>
          {member.gotyPersonalPicks.map(pick => (
            <View key={pick.categoryName} style={styles.row}>
              <Image source={{ uri: gameCoverUrl(pick.imageUrl) }} style={styles.thumb} contentFit="cover" accessible={false} />
              <View style={styles.rowText}>
                <Text style={styles.rowKicker}>{pick.categoryName}</Text>
                <Text style={styles.rowTitle} numberOfLines={1}>{pick.gameTitle}</Text>
              </View>
            </View>
          ))}
        </OverviewCard>
      ) : null}
      <PrivateCard member={member} />
    </>
  );
}

const useStyles = themedStyles(colors => ({
  selector: { gap: spacing.sm, paddingVertical: spacing.xs },
  selectorPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingLeft: 6, paddingRight: spacing.md, maxWidth: 150 },
  selectorPillActive: { borderColor: colors.violet400, backgroundColor: colors.selected },
  selectorPillHighlight: { borderColor: 'rgba(56,189,248,0.45)', backgroundColor: 'rgba(56,189,248,0.08)' },
  selectorIconHighlight: { backgroundColor: 'rgba(56,189,248,0.16)' },
  selectorLabelHighlight: { color: colors.sky400, fontWeight: '800' },
  cardChevron: { marginLeft: 'auto' },
  pressed: { opacity: 0.7 },
  rowTitleSmall: { ...typography.small, fontWeight: '800', color: colors.foreground },
  rowMetaCompare: { ...typography.small, color: colors.sky400 },
  thumbSmall: { width: 32, height: 44, borderRadius: radii.sm, backgroundColor: colors.zinc800 },
  delta: { ...typography.small, fontWeight: '800', color: colors.amber300 },
  clubMark: { width: 24, height: 24, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(56,189,248,0.16)' },
  compareValueClub: { color: colors.sky400 },
  compareExtra: { ...typography.tiny, color: colors.zinc500, textAlign: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendDot: { width: 8, height: 8, borderRadius: radii.full },
  criterionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  criterionLabel: { ...typography.small, color: colors.zinc300, width: 72 },
  criterionBars: { flex: 1, gap: 3 },
  criterionValue: { ...typography.small, color: colors.zinc400, minWidth: 64, textAlign: 'right' },
  barTrack: { height: 6, borderRadius: radii.full, backgroundColor: colors.zinc800, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: radii.full },
  affinityBox: { gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.violet400, backgroundColor: colors.surfaceSofter, padding: spacing.md },
  affinityTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  track: { height: 8, borderRadius: radii.full, backgroundColor: colors.zinc800, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radii.full },
  link: { ...typography.small, fontWeight: '800', color: colors.violet300 },
  selectorIcon: { width: 26, height: 26, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSoft },
  selectorLabel: { ...typography.small, color: colors.zinc400, flexShrink: 1 },
  selectorLabelActive: { color: colors.violet300, fontWeight: '800' },
  card: { gap: spacing.sm, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, padding: spacing.md, marginBottom: spacing.md },
  privateCard: { borderStyle: 'dashed' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.h3, color: colors.foreground },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  rowPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  rowText: { flex: 1, gap: 2 },
  rowKicker: { ...typography.tiny, color: colors.violet300 },
  rowTitle: { ...typography.h3, color: colors.foreground },
  sharedCounts: { flexDirection: 'row', gap: spacing.sm },
  sharedCount: { flex: 1, alignItems: 'center' },
  sharedCountValue: { ...typography.h3, color: colors.foreground },
  sharedCountLabel: { ...typography.small, color: colors.zinc400 },
  rowMeta: { ...typography.small, color: colors.zinc500 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  thumb: { width: 40, height: 52, borderRadius: radii.sm, backgroundColor: colors.zinc800 },
  leaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  leaderCriterion: { ...typography.small, color: colors.zinc400, width: 120 },
  leaderGame: { ...typography.small, color: colors.foreground, flex: 1 },
  privateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  score: { ...typography.small, fontWeight: '800', color: colors.amber300 },
  percent: { ...typography.h2, color: colors.violet300 },
  compareHeader: { flexDirection: 'row', alignItems: 'center' },
  compareRow: { flexDirection: 'row', alignItems: 'center', minHeight: 28 },
  compareCell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  compareLabel: { ...typography.small, color: colors.zinc400, textAlign: 'left' },
  compareValue: { ...typography.small, color: colors.foreground, fontWeight: '800', textAlign: 'center' },
  voteGrid: { flexDirection: 'row', gap: spacing.sm },
  voteCell: { flex: 1, alignItems: 'center', gap: 2, borderRadius: radii.lg, backgroundColor: colors.surfaceSofter, paddingVertical: spacing.sm },
  voteValue: { ...typography.h2, color: colors.foreground },
  voteLabel: { ...typography.tiny, color: colors.zinc500 },
}));
