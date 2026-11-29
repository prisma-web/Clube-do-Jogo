import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  computeRetrospectivePairAffinity,
  formatMonth,
  gameCoverUrl,
  ratingCriterionLabels,
  retrospectiveHighlightLabels,
  voteChoiceLabels,
  type Profile,
  type RatingScale,
  type RetrospectiveAffinity,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { formatHours, formatScore, formatSignedScore } from './retrospective-format';

const VOTE_CHOICES: readonly VoteChoice[] = ['would_play', 'neutral', 'would_not_play'];

function firstName(profile: Profile): string {
  return profile.name?.split(' ')[0] ?? 'Membro';
}

export function MemberSelector({ members, selectedId, onSelect, leading, excludeId }: {
  members: readonly Profile[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  leading?: { label: string; icon: keyof typeof Ionicons.glyphMap };
  excludeId?: string | null;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.selector}>
      {leading ? (
        <Pressable
          onPress={() => onSelect(null)}
          accessibilityRole="button"
          accessibilityLabel={leading.label}
          accessibilityState={{ selected: selectedId === null }}
          style={[styles.selectorPill, selectedId === null && styles.selectorPillActive]}
        >
          <View style={styles.selectorIcon}>
            <Ionicons name={leading.icon} size={14} color={colors.violet300} />
          </View>
          <Text style={[styles.selectorLabel, selectedId === null && styles.selectorLabelActive]}>{leading.label}</Text>
        </Pressable>
      ) : null}
      {members.filter(member => member.id !== excludeId).map(member => {
        const selected = member.id === selectedId;
        return (
          <Pressable
            key={member.id}
            onPress={() => onSelect(member.id)}
            accessibilityRole="button"
            accessibilityLabel={member.name ?? 'Membro'}
            accessibilityState={{ selected }}
            style={[styles.selectorPill, selected && styles.selectorPillActive]}
          >
            <Avatar uri={member.avatar_url} crop={member.avatar_crop} name={member.name} size={26} />
            <Text style={[styles.selectorLabel, selected && styles.selectorLabelActive]} numberOfLines={1}>{firstName(member)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function OverviewCard({ icon, title, children }: { icon: keyof typeof Ionicons.glyphMap; title: string; children: ReactNode }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Ionicons name={icon} size={16} color={colors.violet300} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export function ClubOverview({ data, scale, onOpenMonth }: { data: RetrospectiveYearData; scale: RatingScale; onOpenMonth: (month: string) => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <>
      {data.highlights.length ? (
        <OverviewCard icon="sparkles-outline" title="Destaques do ano">
          {data.highlights.map(highlight => (
            <Pressable
              key={`${highlight.kind}-${highlight.month}`}
              onPress={() => onOpenMonth(highlight.month)}
              accessibilityRole="button"
              accessibilityLabel={`${retrospectiveHighlightLabels[highlight.kind]}: ${highlight.gameTitle}`}
              style={styles.row}
            >
              <Image source={{ uri: gameCoverUrl(highlight.coverUrl) }} style={styles.thumb} contentFit="cover" accessible={false} />
              <View style={styles.rowText}>
                <Text style={styles.rowKicker}>{retrospectiveHighlightLabels[highlight.kind]}</Text>
                <Text style={styles.rowTitle} numberOfLines={1}>{highlight.gameTitle}</Text>
                <Text style={styles.rowMeta} numberOfLines={2}>{highlight.valueLabel} · {highlight.detail}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
            </Pressable>
          ))}
        </OverviewCard>
      ) : null}
      {data.criteriaLeaders.length ? (
        <OverviewCard icon="podium-outline" title="Líderes por critério">
          {data.criteriaLeaders.map(leader => (
            <Pressable
              key={leader.criterion}
              onPress={() => onOpenMonth(leader.month)}
              accessibilityRole="button"
              accessibilityLabel={`${ratingCriterionLabels[leader.criterion]}: ${leader.gameTitle}`}
              style={styles.leaderRow}
            >
              <Text style={styles.leaderCriterion}>{ratingCriterionLabels[leader.criterion]}</Text>
              <Text style={styles.leaderGame} numberOfLines={1}>{leader.gameTitle}</Text>
              <Text style={styles.score}>{formatScore(leader.average, scale)}</Text>
            </Pressable>
          ))}
        </OverviewCard>
      ) : null}
    </>
  );
}

function AffinityRow({ label, affinity, icon }: { label: string; affinity: RetrospectiveAffinity; icon: keyof typeof Ionicons.glyphMap }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Avatar uri={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} size={36} />
      <View style={styles.rowText}>
        <View style={styles.inline}>
          <Ionicons name={icon} size={12} color={colors.zinc400} />
          <Text style={styles.rowKicker}>{label}</Text>
        </View>
        <Text style={styles.rowTitle} numberOfLines={1}>{affinity.profile.name ?? 'Membro'}</Text>
        <Text style={styles.rowMeta}>{affinity.commonGames} jogos em comum</Text>
      </View>
      <Text style={styles.percent}>{affinity.affinityPercent}%</Text>
    </View>
  );
}

function CompareTable({ member, compare, scale }: { member: RetrospectivePersonalSummary; compare: RetrospectivePersonalSummary; scale: RatingScale }) {
  const styles = useStyles();
  const affinity = computeRetrospectivePairAffinity(member, compare);
  const rows: Array<[string, string, string]> = [
    ['Zerados', String(member.finishedCount), String(compare.finishedCount)],
    ['Nota média', member.averageRating === null ? '–' : formatScore(member.averageRating, scale), compare.averageRating === null ? '–' : formatScore(compare.averageRating, scale)],
    ['Horas', formatHours(member.estimatedHours), formatHours(compare.estimatedHours)],
    ['Comentários', String(member.commentsCount), String(compare.commentsCount)],
    ['Favoritos', String(member.favoritesCount), String(compare.favoritesCount)],
  ];
  return (
    <OverviewCard icon="git-compare-outline" title="Lado a lado">
      {affinity ? (
        <View style={styles.privateRow}>
          <Text style={styles.rowMeta}>Afinidade ({affinity.commonGames} jogos em comum)</Text>
          <Text style={styles.percent}>{affinity.affinityPercent}%</Text>
        </View>
      ) : null}
      <View style={styles.compareHeader}>
        <View style={styles.compareCell} />
        <View style={styles.compareCell}>
          <Avatar uri={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} size={24} />
        </View>
        <View style={styles.compareCell}>
          <Avatar uri={compare.profile.avatar_url} crop={compare.profile.avatar_crop} name={compare.profile.name} size={24} />
        </View>
      </View>
      {rows.map(([label, left, right]) => (
        <View key={label} style={styles.compareRow}>
          <Text style={[styles.compareCell, styles.compareLabel]}>{label}</Text>
          <Text style={[styles.compareCell, styles.compareValue]}>{left}</Text>
          <Text style={[styles.compareCell, styles.compareValue]}>{right}</Text>
        </View>
      ))}
    </OverviewCard>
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

export function PersonalOverview({ member, compare, scale, onOpenMonth }: {
  member: RetrospectivePersonalSummary;
  compare: RetrospectivePersonalSummary | null;
  scale: RatingScale;
  onOpenMonth: (month: string) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const outlier = member.biggestOutlier;
  return (
    <>
      {compare ? <CompareTable member={member} compare={compare} scale={scale} /> : null}
      {member.tasteTwin || member.tasteNemesis ? (
        <OverviewCard icon="people-outline" title="Afinidade">
          {member.tasteTwin ? <AffinityRow label="Gêmeo de gosto" icon="heart-outline" affinity={member.tasteTwin} /> : null}
          {member.tasteNemesis ? <AffinityRow label="Nêmesis" icon="flash-outline" affinity={member.tasteNemesis} /> : null}
        </OverviewCard>
      ) : null}
      <OverviewCard icon="checkbox-outline" title="Resumo de votos">
        <View style={styles.voteGrid}>
          {VOTE_CHOICES.map(choice => (
            <View key={choice} style={styles.voteCell}>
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
        <Pressable onPress={() => onOpenMonth(outlier.month)} accessibilityRole="button" accessibilityLabel={`Ponto fora da curva: ${outlier.gameTitle}`} style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="pulse-outline" size={16} color={colors.violet300} />
            <Text style={styles.cardTitle}>Ponto fora da curva</Text>
          </View>
          <Text style={styles.rowTitle}>{outlier.gameTitle}</Text>
          <Text style={styles.rowMeta}>
            Nota {formatScore(outlier.myRating, scale)} contra {formatScore(outlier.clubAverage, scale)} do clube ({formatSignedScore(outlier.delta, scale)})
          </Text>
        </Pressable>
      ) : null}
      {member.gotyPersonalPicks.length ? (
        <OverviewCard icon="ribbon-outline" title="Escolhas no GOTY">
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
  selectorPillActive: { borderColor: colors.violet400, backgroundColor: colors.surface },
  selectorIcon: { width: 26, height: 26, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSoft },
  selectorLabel: { ...typography.small, color: colors.zinc400, flexShrink: 1 },
  selectorLabelActive: { color: colors.violet300, fontWeight: '800' },
  card: { gap: spacing.sm, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, padding: spacing.md, marginBottom: spacing.md },
  privateCard: { borderStyle: 'dashed' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.h3, color: colors.foreground },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  rowText: { flex: 1, gap: 2 },
  rowKicker: { ...typography.tiny, color: colors.violet300 },
  rowTitle: { ...typography.h3, color: colors.foreground },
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
  compareCell: { flex: 1, alignItems: 'center' },
  compareLabel: { ...typography.small, color: colors.zinc400, textAlign: 'left' },
  compareValue: { ...typography.small, color: colors.foreground, fontWeight: '800', textAlign: 'center' },
  voteGrid: { flexDirection: 'row', gap: spacing.sm },
  voteCell: { flex: 1, alignItems: 'center', gap: 2, borderRadius: radii.lg, backgroundColor: colors.surfaceSofter, paddingVertical: spacing.sm },
  voteValue: { ...typography.h2, color: colors.foreground },
  voteLabel: { ...typography.tiny, color: colors.zinc500 },
}));
