import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { getRetrospectiveAvailability, groupEntriesByMonth, profileDiaryNumbers } from '@clube-do-jogo/domain';
import { CountColumns } from '@/components/CountColumns';
import { Screen } from '@/components/Screen';
import { SheetRow } from '@/components/SheetRow';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { EntryRow } from '@/features/library/EntryRow';
import { RegisterGameSheet } from '@/features/library/RegisterGameSheet';
import { retrospectiveViewParams } from '@/features/retrospective';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useApp } from '@/state/app-provider';
import { useDiaryLogs, useProfileStats, type DiaryEntry } from '@/state/diary-queries';
import { pressedStyle, spacing, themedStyles, typography, useThemeColors } from '@/theme';

export default function DiaryScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { isDemo } = useApp();
  const [registering, setRegistering] = useState(false);
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.page}>
      <Stack.Screen
        options={{
          title: 'Diário',
          headerRight: isDemo ? undefined : () => (
            <Pressable onPress={() => setRegistering(true)} accessibilityRole="button" accessibilityLabel="Registrar um jogo" style={pressedStyle(styles.add)}>
              <Ionicons name="add" size={26} color={colors.foreground} />
            </Pressable>
          ),
        }}
      />
      {isDemo ? (
        <EmptyState icon="book-outline" title="Diário indisponível na demonstração" description="Entre com uma conta para registrar seus jogos." />
      ) : <Entries />}
      <RegisterGameSheet visible={registering} onClose={() => setRegistering(false)} />
    </Screen>
  );
}

function Entries() {
  const colors = useThemeColors();
  const styles = useStyles();
  const logs = useDiaryLogs();
  const entries = useMemo(() => logs.data?.pages.flatMap(page => page.entries) ?? [], [logs.data]);
  const sections = useMemo(() => groupEntriesByMonth(entries).map(group => ({ title: group.label, key: group.key, data: group.entries })), [entries]);
  const loading = useLoadingHold(logs.isLoading);

  if (loading.hold) return <LoadingState label="Carregando diário…" visible={loading.visible} />;
  if (logs.isError && !entries.length) return <ErrorState message={logs.error.message} onRetry={() => void logs.refetch()} />;
  return (
    <SectionList
      sections={sections}
      keyExtractor={(entry: DiaryEntry) => entry.id}
      contentContainerStyle={styles.content}
      stickySectionHeadersEnabled={false}
      onEndReached={() => { if (logs.hasNextPage && !logs.isFetchingNextPage) void logs.fetchNextPage(); }}
      onEndReachedThreshold={0.5}
      refreshing={logs.isRefetching && !logs.isFetchingNextPage}
      onRefresh={() => void logs.refetch()}
      ListHeaderComponent={<YearSummary />}
      ListEmptyComponent={<EmptyState icon="book-outline" title="Seu diário está vazio" description="Toque em + ou em Registrar na ficha de um jogo." />}
      renderSectionHeader={({ section }) => <Text style={styles.month}>{section.title}</Text>}
      ListFooterComponent={logs.isFetchingNextPage ? <ActivityIndicator color={colors.violet400} style={styles.footer} /> : null}
      renderItem={({ item }) => <EntryRow entry={item} />}
    />
  );
}

function YearSummary() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const stats = useProfileStats();
  const retrospective = getRetrospectiveAvailability();
  const numbers = stats.data?.visible ? profileDiaryNumbers(stats.data, new Date().getFullYear()) : [];
  return (
    <View style={styles.summary}>
      {stats.isLoading || numbers.length ? <CountColumns counts={numbers} accessibilityLabel="Números do diário" /> : null}
      {retrospective.active ? (
        <SheetRow
          icon="map-outline"
          iconColor={colors.violet300}
          label={`Retrospectiva ${retrospective.year}`}
          detail="Abrir"
          onPress={() => router.push({ pathname: '/(app)/retrospectiva/[year]', params: { year: String(retrospective.year), modo: retrospectiveViewParams.personal } })}
        />
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  page: { paddingHorizontal: 0, paddingTop: 0 },
  add: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2 },
  summary: { gap: spacing.sm, paddingTop: spacing.sm },
  month: { ...typography.h3, fontSize: 15, color: colors.zinc400, marginTop: spacing.lg, marginBottom: spacing.xs },
  footer: { paddingVertical: spacing.lg },
}));
