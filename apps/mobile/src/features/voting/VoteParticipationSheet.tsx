import { ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { everyoneVoted, pendingVotesLabel, votingProgressLabels } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { gameCoverUrl } from '@/lib/media';
import { useVoteParticipation } from '@/state/queries';
import { decorSquare, radii, spacing, themedStyles, typography } from '@/theme';
import { participationSections } from '@clube-do-jogo/domain';

export function VoteParticipationSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} title={votingProgressLabels.participation} description={votingProgressLabels.participationDescription} onClose={onClose}>
      {visible ? <Participation /> : null}
    </Sheet>
  );
}

function Participation() {
  const styles = useStyles();
  const query = useVoteParticipation();

  function content() {
    if (query.isPending) return <LoadingState />;
    if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
    if (query.data.games.length === 0) return <EmptyState icon="trophy-outline" title="A votação está vazia" />;
    if (everyoneVoted(query.data)) return <EmptyState icon="checkmark-circle-outline" title={votingProgressLabels.everyoneVoted} />;
    const { pending, done } = participationSections(query.data);
    return (
      <>
        {pending.map(({ member, games }) => (
          <View key={member.id} style={styles.card}>
            <View style={styles.person}>
              <Avatar uri={member.avatar_url} crop={member.avatar_crop} name={member.name} size={40} />
              <View style={styles.personInfo}>
                <Text style={styles.name} numberOfLines={1}>{member.name}</Text>
                <Text style={styles.pending}>{pendingVotesLabel(games.length)}</Text>
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.covers}>
              {games.map(game => (
                <Image key={game.id} source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cover} contentFit="cover" accessibilityLabel={`Capa de ${game.title}`} />
              ))}
            </ScrollView>
          </View>
        ))}
        {done.length > 0 ? (
          <>
            <Text style={styles.doneTitle} accessibilityRole="header">{votingProgressLabels.memberDone}</Text>
            {done.map(member => (
              <View key={member.id} style={styles.person}>
                <Avatar uri={member.avatar_url} crop={member.avatar_crop} name={member.name} size={28} />
                <Text style={styles.doneName} numberOfLines={1}>{member.name}</Text>
              </View>
            ))}
          </>
        ) : null}
      </>
    );
  }

  return <SheetScrollView contentContainerStyle={styles.body}>{content()}</SheetScrollView>;
}

const useStyles = themedStyles((colors, { decor }) => ({
  body: { padding: spacing.lg, gap: spacing.sm },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairlineSoft, backgroundColor: colors.surfaceSofter },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  personInfo: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...typography.h3, color: colors.foreground },
  pending: { ...typography.small, color: colors.zinc400 },
  covers: { gap: spacing.sm },
  cover: { width: 36, height: 48, borderRadius: radii.sm, backgroundColor: colors.zinc900, ...decorSquare(decor) },
  doneTitle: { ...typography.small, color: colors.zinc500, marginTop: spacing.sm },
  doneName: { ...typography.small, flex: 1, color: colors.zinc300 },
}));
