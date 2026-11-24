import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { cycleGameName, cycleTiming } from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useClubCycles } from '@/state/club-queries';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

/** Past cycles of the active club, newest first; each opens its own page. */
export default function PastCyclesScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const cycles = useClubCycles();
  const past = (cycles.data?.cycles ?? []).filter(cycle => cycle.status === 'closed');
  return (
    <Screen edges={[]} onRefresh={() => void cycles.refetch()} refreshing={cycles.isRefetching}>
      {cycles.isLoading ? (
        <LoadingState label="Carregando ciclos…" />
      ) : cycles.isError ? (
        <ErrorState message={cycles.error.message} onRetry={() => void cycles.refetch()} />
      ) : past.length ? (
        <View style={styles.list}>
          {past.map(cycle => (
            <Pressable
              key={cycle.month}
              onPress={() => router.push({ pathname: '/(app)/clube/ciclos/[month]', params: { month: cycle.month } })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Image source={{ uri: gameCoverUrl(cycle.game?.image_url) }} style={styles.cover} contentFit="cover" />
              <View style={styles.text}>
                <Text style={styles.name}>{cycleGameName(cycle, { withYear: true })}</Text>
                <Text style={styles.title} numberOfLines={2}>{cycle.game?.title ?? 'Jogo removido do catálogo'}</Text>
                {cycleTiming(cycle, true) ? <Text style={styles.meta}>{cycleTiming(cycle, true)}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.zinc600} />
            </Pressable>
          ))}
        </View>
      ) : (
        <EmptyState icon="time-outline" title="Nenhum ciclo encerrado" description="Quando o ciclo atual terminar, ele aparece aqui." />
      )}
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radii.lg, backgroundColor: colors.surfaceSofter, borderWidth: 1, borderColor: colors.hairline },
  pressed: { opacity: 0.85 },
  cover: { width: 52, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 12, fontWeight: '800', color: colors.amber300 },
  title: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  meta: { fontSize: 12, color: colors.zinc500 },
}));
