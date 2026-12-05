import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  everyMemberCollapsed,
  everyoneVoted,
  participationSections,
  pendingVotesLabel,
  toggleAllMembersCollapsed,
  toggleMemberCollapsed,
  votingProgressLabels,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { gameCoverUrl } from '@/lib/media';
import { useVoteParticipation } from '@/state/queries';
import { decorSquare, radii, spacing, themedStyles, typography } from '@/theme';

export function VoteParticipationSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} title={votingProgressLabels.participation} description={votingProgressLabels.participationDescription} onClose={onClose}>
      {visible ? <Participation onClose={onClose} /> : null}
    </Sheet>
  );
}

function Participation({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const query = useVoteParticipation();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  function openGame(gameId: string) {
    onClose();
    router.push({ pathname: '/(app)/jogos/[id]', params: { id: gameId } });
  }

  function content() {
    if (query.isPending) return <LoadingState />;
    if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
    if (query.data.games.length === 0) return <EmptyState icon="trophy-outline" title="A votação está vazia" />;
    if (everyoneVoted(query.data)) return <EmptyState icon="checkmark-circle-outline" title={votingProgressLabels.everyoneVoted} />;
    const { pending, done } = participationSections(query.data);
    const allCollapsed = everyMemberCollapsed(pending, collapsed);
    return (
      <>
        {pending.length > 1 ? (
          <Pressable
            onPress={() => setCollapsed(current => toggleAllMembersCollapsed(pending, current))}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.toggleAll}
          >
            <Text style={styles.toggleAllText}>{allCollapsed ? votingProgressLabels.expandAll : votingProgressLabels.collapseAll}</Text>
          </Pressable>
        ) : null}
        {pending.map(({ member, games }) => {
          const isCollapsed = collapsed.has(member.id);
          return (
            <View key={member.id} style={styles.card}>
              <Pressable
                onPress={() => setCollapsed(current => toggleMemberCollapsed(current, member.id))}
                accessibilityRole="button"
                accessibilityState={{ expanded: !isCollapsed }}
                accessibilityLabel={`${member.name}, ${pendingVotesLabel(games.length)}`}
                style={styles.person}
              >
                <Avatar uri={member.avatar_url} crop={member.avatar_crop} name={member.name} size={40} />
                <View style={styles.personInfo}>
                  <Text style={styles.name} numberOfLines={1}>{member.name}</Text>
                  <Text style={styles.pending}>{pendingVotesLabel(games.length)}</Text>
                </View>
                <Ionicons name={isCollapsed ? 'chevron-forward' : 'chevron-down'} size={18} style={styles.chevron} />
              </Pressable>
              {isCollapsed ? null : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.covers}>
                  {games.map(game => (
                    <Pressable key={game.id} onPress={() => openGame(game.id)} accessibilityRole="link" accessibilityLabel={game.title}>
                      <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cover} contentFit="cover" />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
          );
        })}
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
  chevron: { color: colors.zinc400 },
  toggleAll: { alignSelf: 'flex-end', paddingVertical: spacing.xs },
  toggleAllText: { ...typography.small, color: colors.foreground, fontWeight: '600' },
  covers: { gap: spacing.sm },
  cover: { width: 36, height: 48, borderRadius: radii.sm, backgroundColor: colors.zinc900, ...decorSquare(decor) },
  doneTitle: { ...typography.small, color: colors.zinc500, marginTop: spacing.sm },
  doneName: { ...typography.small, flex: 1, color: colors.zinc300 },
}));
