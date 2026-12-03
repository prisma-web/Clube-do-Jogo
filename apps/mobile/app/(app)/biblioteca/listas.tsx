import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ListCard } from '@/features/diary/ListCard';
import { CreateListSheet } from '@/features/library/CreateListSheet';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useApp } from '@/state/app-provider';
import { useLists } from '@/state/diary-queries';
import { spacing, themedStyles, useThemeColors } from '@/theme';

export default function ListsScreen() {
  const styles = useStyles();
  const { isDemo } = useApp();
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: 'Listas' }} />
      {isDemo ? (
        <EmptyState icon="list-outline" title="Listas indisponíveis na demonstração" description="Entre com uma conta para criar listas." />
      ) : <Lists />}
    </Screen>
  );
}

function Lists() {
  const colors = useThemeColors();
  const styles = useStyles();
  const lists = useLists();
  const [creating, setCreating] = useState(false);
  const loading = useLoadingHold(lists.isLoading);

  if (loading.hold) return <LoadingState label="Carregando listas…" visible={loading.visible} />;
  if (lists.isError && !lists.data) return <ErrorState message={lists.error.message} onRetry={() => void lists.refetch()} />;
  return (
    <>
      <FlatList
        data={lists.data}
        keyExtractor={list => list.id}
        contentContainerStyle={styles.content}
        refreshing={lists.isRefetching}
        onRefresh={() => void lists.refetch()}
        ListHeaderComponent={
          <View style={styles.header}>
            <Button label="Criar lista" variant="secondary" icon={<Ionicons name="add" size={18} color={colors.violet300} />} onPress={() => setCreating(true)} />
          </View>
        }
        ListEmptyComponent={<EmptyState icon="list-outline" title="Nenhuma lista" description="Crie a primeira para juntar jogos." />}
        renderItem={({ item }) => <ListCard list={item} />}
      />
      <CreateListSheet visible={creating} onClose={() => setCreating(false)} />
    </>
  );
}

const useStyles = themedStyles(() => ({
  page: { paddingHorizontal: 0, paddingTop: 0 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl * 2, gap: spacing.sm },
  header: { marginBottom: spacing.xs },
}));
