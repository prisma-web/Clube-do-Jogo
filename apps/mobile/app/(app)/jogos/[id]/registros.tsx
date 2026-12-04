import { Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registroLabels, type GameAction } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useGameActions } from '@/features/diary/game-actions-context';
import { RegistroRow } from '@/features/diary/RegistroRow';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useGame } from '@/state/queries';
import { useGameRegistros } from '@/state/registro-queries';
import { decorPanel, pressedStyle, radii, spacing, themedStyles, typography } from '@/theme';

const ADD: GameAction = { id: 'add', label: registroLabels.add, primary: false, opensForm: true };

export default function GameRegistrosScreen() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const gameId = String(id);
  const game = useGame(gameId).data;
  const registros = useGameRegistros(gameId);
  const actions = useGameActions();
  const loading = useLoadingHold(registros.isLoading || !game);
  const list = registros.data?.registros ?? [];

  return (
    <View style={styles.page}>
      <Stack.Screen
        options={{
          title: registroLabels.section,
          headerRight: game && registros.data ? () => (
            <Pressable onPress={() => actions.run(game, ADD)} accessibilityRole="button" style={pressedStyle(styles.add)}>
              <Text style={styles.addLabel}>{registroLabels.add}</Text>
            </Pressable>
          ) : undefined,
        }}
      />
      {registros.isError && !registros.data ? (
        <View style={styles.content}><ErrorState message={registros.error.message} onRetry={() => void registros.refetch()} /></View>
      ) : loading.hold || !game ? (
        <LoadingState label="Carregando registros…" visible={loading.visible} />
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxxl }]}>
          <Text style={styles.title}>{game.title}</Text>
          {list.length ? (
            <View style={styles.card}>
              {list.map((registro, index) => (
                <RegistroRow key={registro.id} registro={registro} separated={index > 0} onPress={() => actions.edit(game, registro)} />
              ))}
            </View>
          ) : (
            <>
              <EmptyState icon="time-outline" title="Nenhum registro" description="Adicione uma vez que você jogou." />
              <Button label={registroLabels.add} onPress={() => actions.run(game, ADD)} />
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  page: { flex: 1, backgroundColor: colors.background },
  add: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  addLabel: { fontSize: 16, fontWeight: '600', color: colors.violet300 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  title: { ...typography.h3, color: colors.foreground },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, overflow: 'hidden', ...decorPanel(decor) },
}));
