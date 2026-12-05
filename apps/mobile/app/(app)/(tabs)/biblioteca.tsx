import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter, type Href } from 'expo-router';
import { GAME_STATUS_LABELS, libraryEntries, shelvesByStatus, type GameStatus } from '@clube-do-jogo/domain';
import { GameCard } from '@/components/GameCard';
import { useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { CreateListSheet } from '@/features/library/CreateListSheet';
import { EntryRow } from '@/features/library/EntryRow';
import { RegisterGameSheet } from '@/features/library/RegisterGameSheet';
import { useNotedGames } from '@/features/library/use-noted-games';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { useApp } from '@/state/app-provider';
import { useDiaryLogs, useFavorites, useLists, useProfileStats, useShelves, type ShelfEntry } from '@/state/diary-queries';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

const SHELF_LIMIT = 12;
const CARDS_IN_VIEW = 3.25;
const LATEST_ENTRIES = 5;

export default function LibraryScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { isDemo } = useApp();
  const { layer, open, close } = useSheetLayer<'menu' | 'register' | 'list'>();
  const shelves = useShelves();
  const favorites = useFavorites();
  const logs = useDiaryLogs();
  const lists = useLists();
  const stats = useProfileStats();
  const noted = useNotedGames();
  const grouped = useMemo(() => shelvesByStatus(shelves.data ?? []), [shelves.data]);
  const latest = logs.data?.pages[0]?.entries.slice(0, LATEST_ENTRIES) ?? [];
  const loading = useLoadingHold(shelves.isLoading || logs.isLoading);

  if (isDemo) {
    return (
      <Screen>
        <EmptyState icon="library-outline" title="Biblioteca indisponível na demonstração" description="Entre com uma conta para guardar seus jogos." />
      </Screen>
    );
  }
  return (
    <>
      <Tabs.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => open('menu')} accessibilityRole="button" accessibilityLabel="Adicionar" style={pressedStyle(styles.add)}>
              <Ionicons name="add" size={26} color={colors.foreground} />
            </Pressable>
          ),
        }}
      />
      <Screen
        refreshing={shelves.isRefetching || (logs.isRefetching && !logs.isFetchingNextPage)}
        onRefresh={() => void Promise.all([shelves.refetch(), favorites.refetch(), logs.refetch(), lists.refetch(), stats.refetch()])}
      >
        <View style={styles.tiles}>
          <Tile icon="game-controller-outline" label="Jogos" count={shelves.data && libraryEntries(shelves.data, favorites.data ?? []).length} href="/(app)/biblioteca/jogos" />
          <Tile icon="book-outline" label="Diário" count={stats.data?.visible ? stats.data.logs : undefined} href="/(app)/biblioteca/diario" />
          <Tile icon="list-outline" label="Listas" count={lists.data?.length} href="/(app)/biblioteca/listas" />
          <Tile icon="document-text-outline" label="Anotações" count={noted.data?.length} href="/(app)/biblioteca/anotacoes" />
        </View>
        {loading.hold ? <LoadingState label="Carregando biblioteca…" visible={loading.visible} /> : shelves.isError && !shelves.data ? (
          <ErrorState message={shelves.error.message} onRetry={() => void shelves.refetch()} />
        ) : (
          <>
            <Shelf title={GAME_STATUS_LABELS.playing} status="playing" entries={grouped.playing} />
            <Shelf title={GAME_STATUS_LABELS.want} status="want" entries={grouped.want} />
            {latest.length ? (
              <Section title="Últimos registros" href="/(app)/biblioteca/diario">
                {latest.map(entry => <EntryRow key={entry.id} entry={entry} caption="month" />)}
              </Section>
            ) : null}
            {!shelves.data?.length && !latest.length ? (
              <EmptyState icon="library-outline" title="Sua biblioteca está vazia" description="Toque em + para registrar o primeiro jogo." />
            ) : null}
          </>
        )}
      </Screen>
      <Sheet visible={layer === 'menu'} title="Adicionar" onClose={close}>
        <SheetScrollView contentContainerStyle={styles.menu}>
          <SheetRow icon="create-outline" label="Registrar um jogo" onPress={() => open('register')} />
          <SheetRow icon="list-outline" label="Criar lista" onPress={() => open('list')} />
        </SheetScrollView>
      </Sheet>
      <RegisterGameSheet visible={layer === 'register'} onClose={close} />
      <CreateListSheet visible={layer === 'list'} onClose={close} />
    </>
  );
}

function Tile({ icon, label, count, href }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; count?: number; href: Href }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      style={pressedStyle(styles.tile)}
    >
      <Ionicons name={icon} size={20} color={colors.violet300} />
      <Text style={styles.tileLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.tileCount}>{count?.toLocaleString('pt-BR') ?? ''}</Text>
    </Pressable>
  );
}

function Section({ title, href, children }: { title: string; href: Href; children: ReactNode }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  return (
    <View style={styles.section}>
      <Pressable onPress={() => router.push(href)} accessibilityRole="button" accessibilityLabel={`${title}, ver tudo`} style={pressedStyle(styles.sectionHeader)}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.zinc400} />
      </Pressable>
      {children}
    </View>
  );
}

function Shelf({ title, status, entries }: { title: string; status: GameStatus; entries: ShelfEntry[] }) {
  const styles = useStyles();
  const handlers = useGameHandlers();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(150, Math.floor((width - spacing.lg - spacing.md * 3) / CARDS_IN_VIEW));
  if (!entries.length) return null;
  return (
    <Section title={title} href={{ pathname: '/(app)/biblioteca/jogos', params: { situacao: status } }}>
      <FlatList
        horizontal
        data={entries.slice(0, SHELF_LIMIT)}
        keyExtractor={entry => entry.game.id}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={4}
        style={styles.shelf}
        contentContainerStyle={styles.shelfContent}
        renderItem={({ item }) => <GameCard game={item.game} rating={item.rating} width={cardWidth} {...handlers} />}
      />
    </Section>
  );
}

const useStyles = themedStyles(colors => ({
  add: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexBasis: '45%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  tileLabel: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.foreground },
  tileCount: { fontSize: 14, color: colors.zinc400, fontVariant: ['tabular-nums'] },
  section: { marginTop: spacing.lg },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  sectionTitle: { ...typography.h3, color: colors.foreground },
  shelf: { marginHorizontal: -spacing.lg },
  shelfContent: { paddingHorizontal: spacing.lg, gap: spacing.md },
  menu: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
}));
