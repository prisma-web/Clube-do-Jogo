import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { pendingVotesMessage, votingProgressLabels, type PendingClubVotes } from '@clube-do-jogo/domain';
import { useApp } from '@/state/app-provider';
import { usePendingVotes } from '@/state/queries';
import { decorSquare, pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

export function PendingVotesCard() {
  const styles = useStyles();
  const colors = useThemeColors();
  const router = useRouter();
  const { clubId, selectClub } = useApp();
  const clubs = usePendingVotes().data ?? [];
  if (!clubs.length) return null;

  async function open(club: PendingClubVotes) {
    if (club.clubId !== clubId) await selectClub(club.clubId);
    router.push({ pathname: '/(app)/clube/votacao', params: { rapida: '1' } });
  }

  return (
    <View style={styles.card} accessibilityLabel="Votações com jogos sem o seu voto">
      {clubs.map((club, index) => (
        <Fragment key={club.clubId}>
          {index > 0 ? <View style={styles.divider} /> : null}
          <Pressable
            onPress={() => void open(club)}
            accessibilityRole="link"
            accessibilityLabel={`${pendingVotesMessage(club.pending)} em ${club.clubName}. ${votingProgressLabels.quickVotingAction}`}
            style={pressedStyle(styles.row)}
          >
            <View style={styles.icon}>
              <Ionicons name="flash" size={17} color={colors.violet300} />
            </View>
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={1}>{pendingVotesMessage(club.pending)}</Text>
              <View style={styles.detailRow}>
                <Text style={styles.detail} numberOfLines={1}>{club.clubName}</Text>
                {club.total > 0 ? (
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${((club.total - club.pending) / club.total) * 100}%` }]} />
                  </View>
                ) : null}
              </View>
            </View>
            <Text style={styles.action}>{votingProgressLabels.quickVotingAction}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.zinc500} />
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  card: { marginBottom: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card, overflow: 'hidden', ...decorSquare(decor) },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: spacing.md + 36 + spacing.md, backgroundColor: colors.hairline },
  icon: { width: 36, height: 36, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.selected },
  text: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detail: { flexShrink: 1, fontSize: 13, color: colors.zinc400 },
  track: { width: 44, height: 4, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radii.full, backgroundColor: colors.violet400 },
  action: { fontSize: 13, fontWeight: '700', color: colors.violet300 },
}));
