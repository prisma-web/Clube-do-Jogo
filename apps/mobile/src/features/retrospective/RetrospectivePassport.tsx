import { useState } from 'react';
import { Pressable, Share, Switch, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  gameCoverUrl,
  type Game,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { getCanonicalRetrospectiveUrl } from '@/features/media/canonical-url';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { formatHours, formatScore } from './retrospective-format';

const COVER_LIMIT = 6;

interface PassportStat {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}

function passportGames(data: RetrospectiveYearData, member: RetrospectivePersonalSummary | null): Game[] {
  if (member) {
    const finished = member.stages.filter(stage => stage.status === 'finished');
    return (finished.length ? finished : member.stages).slice(0, COVER_LIMIT).map(stage => stage.game);
  }
  return [...data.stages]
    .sort((left, right) => (right.averageRating ?? -1) - (left.averageRating ?? -1))
    .slice(0, COVER_LIMIT)
    .map(stage => stage.game);
}

function passportStats(data: RetrospectiveYearData, member: RetrospectivePersonalSummary | null, scale: RatingScale, showAverage: boolean): PassportStat[] {
  const average = member ? member.averageRating : null;
  const stats: PassportStat[] = member
    ? [
        { icon: 'checkmark-done-outline', label: 'Zerados', value: `${member.finishedCount}/${member.totalCycles}` },
        { icon: 'time-outline', label: 'Horas', value: formatHours(member.estimatedHours) },
        { icon: 'flame-outline', label: 'Sequência', value: String(member.longestStreak) },
        { icon: 'chatbubbles-outline', label: 'Comentários', value: String(member.commentsCount) },
      ]
    : [
        { icon: 'map-outline', label: 'Ciclos', value: String(data.stages.length) },
        { icon: 'checkmark-done-outline', label: 'Zeradas', value: String(data.totalFinishes) },
        { icon: 'time-outline', label: 'Horas', value: formatHours(data.totalEstimatedHours) },
        { icon: 'chatbubbles-outline', label: 'Comentários', value: String(data.totalComments) },
      ];
  if (member && showAverage && average !== null) stats.push({ icon: 'star-outline', label: 'Nota média', value: formatScore(average, scale) });
  return stats;
}

export function passportShareMessage({ data, member, scale, showAverage }: {
  data: RetrospectiveYearData;
  member: RetrospectivePersonalSummary | null;
  scale: RatingScale;
  showAverage: boolean;
}): string {
  const name = member?.profile.name ?? 'Membro';
  const title = member ? `Passaporte ${data.year} de ${name} no Clube do Jogo` : `Retrospectiva ${data.year} do Clube do Jogo`;
  const stats = passportStats(data, member, scale, showAverage).map(stat => `${stat.label}: ${stat.value}`).join(' · ');
  const games = passportGames(data, member).map(game => game.title).join(', ');
  const link = getCanonicalRetrospectiveUrl(data.year, member?.profile.id);
  return [title, stats, games ? `Jogos: ${games}` : null, link].filter(Boolean).join('\n');
}

export function RetrospectivePassport({ data, member, scale }: {
  data: RetrospectiveYearData;
  member: RetrospectivePersonalSummary | null;
  scale: RatingScale;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [showAverage, setShowAverage] = useState(false);
  const games = passportGames(data, member);
  const stats = passportStats(data, member, scale, showAverage);
  const name = member?.profile.name ?? 'Membro';

  async function share() {
    try {
      await Share.share({ message: passportShareMessage({ data, member, scale, showAverage }) });
    } catch {
    }
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.card}>
        <View style={styles.header}>
          {member ? (
            <Avatar uri={member.profile.avatar_url} crop={member.profile.avatar_crop} name={name} size={56} />
          ) : (
            <View style={styles.clubMark}>
              <Ionicons name="earth-outline" size={28} color={colors.violet300} />
            </View>
          )}
          <View style={styles.headerText}>
            <Text style={styles.kicker}>{member ? `Passaporte ${data.year}` : `Clube do Jogo · ${data.year}`}</Text>
            <Text style={styles.title} numberOfLines={1}>{member ? name : 'Retrospectiva do clube'}</Text>
            <Text style={styles.subtitle}>{data.stages.length} {data.stages.length === 1 ? 'ciclo' : 'ciclos'}</Text>
          </View>
        </View>
        {games.length ? (
          <View style={styles.covers}>
            {games.map(game => (
              <Image key={game.id} source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cover} contentFit="cover" accessibilityLabel={`Capa de ${game.title}`} />
            ))}
          </View>
        ) : null}
        <View style={styles.stats}>
          {stats.map(stat => (
            <View key={stat.label} style={styles.stat}>
              <Ionicons name={stat.icon} size={15} color={colors.violet300} />
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.privacy}>
          <Ionicons name="lock-closed-outline" size={13} color={colors.zinc500} />
          <Text style={styles.privacyLabel}>Anotações privadas nunca entram no card.</Text>
        </View>
      </View>
      {member ? (
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Mostrar nota média</Text>
          <Switch
            value={showAverage}
            onValueChange={setShowAverage}
            disabled={member.averageRating === null}
            trackColor={{ false: colors.zinc700, true: colors.violet500 }}
            thumbColor={colors.white}
            accessibilityLabel="Mostrar nota média no card"
          />
        </View>
      ) : null}
      <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Compartilhar card da retrospectiva" style={styles.shareButton}>
        <Ionicons name="share-outline" size={16} color={colors.primaryOn} />
        <Text style={styles.shareLabel}>Compartilhar</Text>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  wrapper: { gap: spacing.md, marginBottom: spacing.lg },
  card: { gap: spacing.md, borderRadius: radii.xxl, borderWidth: 1, borderColor: colors.violet600, backgroundColor: colors.surface, padding: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  clubMark: { width: 56, height: 56, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  headerText: { flex: 1, gap: 2 },
  kicker: { ...typography.tiny, color: colors.violet300 },
  title: { ...typography.h2, color: colors.foreground },
  subtitle: { ...typography.small, color: colors.zinc500 },
  covers: { flexDirection: 'row', gap: spacing.xs },
  cover: { flex: 1, aspectRatio: 3 / 4, maxWidth: 64, borderRadius: radii.sm, backgroundColor: colors.zinc800 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: { flexGrow: 1, flexBasis: '45%', gap: 2, borderRadius: radii.lg, backgroundColor: colors.surfaceSoft, padding: spacing.md },
  statValue: { ...typography.h3, color: colors.foreground },
  statLabel: { ...typography.tiny, color: colors.zinc500 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  privacyLabel: { ...typography.small, color: colors.zinc500 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md, minHeight: 52 },
  toggleLabel: { ...typography.small, color: colors.zinc300 },
  shareButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 48, borderRadius: radii.full, backgroundColor: colors.violet600 },
  shareLabel: { ...typography.h3, color: colors.primaryOn },
}));
