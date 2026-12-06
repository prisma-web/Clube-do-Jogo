import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { buildClubShelf, monthClosingLabels } from '@clube-do-jogo/domain';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ClubShelf, MonthBackCover, MonthStory } from '@/features/month-closing';
import { useClubCycles } from '@/state/club-queries';
import { useMonthClosing } from '@/state/month-closing-queries';
import { spacing, themedStyles, typography } from '@/theme';

export default function ClubShelfScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { mes } = useLocalSearchParams<{ mes?: string }>();
  const cyclesQuery = useClubCycles();
  const boxes = useMemo(() => buildClubShelf(cyclesQuery.data?.cycles ?? []), [cyclesQuery.data]);
  const closedMonths = boxes.filter(box => box.closed && box.game).map(box => box.month);
  const month = mes && closedMonths.includes(mes) ? mes : closedMonths[closedMonths.length - 1] ?? null;
  const closingQuery = useMonthClosing(month);

  return (
    <Screen
      edges={[]}
      onRefresh={() => Promise.all([cyclesQuery.refetch(), month ? closingQuery.refetch() : Promise.resolve()])}
      refreshing={cyclesQuery.isRefetching || closingQuery.isRefetching}
    >
      <Text style={styles.subtitle}>
        {closedMonths.length ? `${closedMonths.length} ${closedMonths.length === 1 ? 'mês fechado' : 'meses fechados'}. Toque numa caixa para ver a contracapa.` : monthClosingLabels.shelfEmpty}
      </Text>
      {cyclesQuery.isLoading ? <LoadingState label="Carregando estante…" /> : cyclesQuery.isError ? (
        <ErrorState message={cyclesQuery.error.message} onRetry={() => void cyclesQuery.refetch()} />
      ) : !closedMonths.length ? (
        <EmptyState icon="library-outline" title={monthClosingLabels.shelf} description={monthClosingLabels.shelfEmpty} />
      ) : (
        <View style={styles.content}>
          <ClubShelf boxes={boxes} selectedMonth={month} onSelect={next => router.setParams({ mes: next })} />
          {closingQuery.isLoading ? <LoadingState label="Abrindo a contracapa…" /> : closingQuery.isError ? (
            <ErrorState message={closingQuery.error.message} onRetry={() => void closingQuery.refetch()} />
          ) : closingQuery.data ? (
            <View>
              <MonthBackCover closing={closingQuery.data} />
              <MonthStory closing={closingQuery.data} />
            </View>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  subtitle: { ...typography.small, fontWeight: '500', color: colors.zinc400, marginBottom: spacing.sm },
  content: { gap: spacing.xl },
}));
