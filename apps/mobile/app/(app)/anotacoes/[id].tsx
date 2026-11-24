import { useMemo } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMonth } from '@clube-do-jogo/domain';
import { PrivateNotes, type NoteCycleMarker } from '@/features/notes/PrivateNotes';
import { useGame } from '@/state/queries';
import { useGameClubRelations } from '@/state/diary-queries';
import { spacing, themedStyles } from '@/theme';

/**
 * The game's own notes page (docs/phase3-redesign.md › 3): the personal log book of the game, full screen,
 * with the composer at the bottom. Notes written while the game was a club's cycle game get a marker.
 */
export default function GameNotesScreen() {
  const styles = useStyles();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const gameId = String(id);
  const game = useGame(gameId);
  const relations = useGameClubRelations(gameId);
  const markers = useMemo<NoteCycleMarker[]>(
    () => (relations.data ?? [])
      .filter(relation => relation.kind !== 'voting' && relation.started_at)
      .map(relation => ({
        start: relation.started_at!,
        end: relation.kind === 'current' ? null : relation.ends_at ?? null,
        label: `Durante o ciclo de ${relation.club_name} · ${formatMonth(relation.month)}`,
      })),
    [relations.data],
  );
  const gameTitle = game.data?.title || title;

  return (
    <SafeAreaView edges={['bottom']} style={styles.page}>
      <Stack.Screen options={{ title: gameTitle ? `Anotações · ${gameTitle}` : 'Anotações' }} />
      <KeyboardAvoidingView
        style={styles.page}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <View style={styles.content}>
          <PrivateNotes gameId={gameId} personal markers={markers} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = themedStyles(colors => ({
  page: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
}));
