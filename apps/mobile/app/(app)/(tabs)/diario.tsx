import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, SectionList, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  GAME_STATUSES,
  countGames,
  groupEntriesByMonth,
  parseDay,
  shelvesByStatus,
  type GameStatus,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Screen } from '@/components/Screen';
import { Sheet } from '@/components/Sheet';
import { SwipeTabs, type SwipeTabOption } from '@/components/SwipeTabs';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useGameActions } from '@/features/diary/GameActions';
import { GamePoster } from '@/features/diary/GamePoster';
import { Stars } from '@/features/diary/Stars';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { usePersistentState } from '@/hooks/use-persistent-state';
import { useTabScrollToTop } from '@/hooks/use-tab-scroll-to-top';
import { useApp } from '@/state/app-provider';
import { useDiaryLogs, useFavorites, useLists, useShelves, type DiaryEntry, type DiaryGame } from '@/state/diary-queries';
import { useDiscoveryPages } from '@/state/library-queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

type Tab = 'diario' | 'jogos' | 'listas' | 'favoritos';
const TABS: ReadonlyArray<SwipeTabOption<Tab>> = [
  { value: 'diario', label: 'Diário' },
  { value: 'jogos', label: 'Jogos' },
  { value: 'listas', label: 'Listas' },
  { value: 'favoritos', label: 'Favoritos' },
];
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

export default function DiaryScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { isDemo } = useApp();
  const [tab, setTab, tabStatus] = usePersistentState<Tab>('clube-do-jogo:mobile:diary-tab', 'diario');
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <Screen scroll={false} contentContainerStyle={styles.noPad}>
      <View style={styles.header}>
        <Text style={styles.pageTitle}>Diário</Text>
        <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel="Registrar um jogo" style={styles.addButton}>
          <Ionicons name="add" size={24} color={colors.primaryOn} />
        </Pressable>
      </View>
      {tabStatus.hydrated ? (
        <SwipeTabs options={TABS} value={tab} onChange={setTab} fill barStyle={styles.segmented} accessibilityLabel="Seções do diário">
          {item => isDemo ? (
            <EmptyState icon="book-outline" title="Diário indisponível na demonstração" description="Entre com uma conta para registrar seus jogos." />
          ) : item === 'diario' ? (
            <Entries />
          ) : item === 'jogos' ? (
            <Shelves />
          ) : item === 'listas' ? (
            <Lists />
          ) : (
            <Favorites />
          )}
        </SwipeTabs>
      ) : null}
      <Sheet visible={pickerOpen} title="Registrar um jogo" onClose={() => setPickerOpen(false)}>
        <GamePicker onPick={() => setPickerOpen(false)} />
      </Sheet>
    </Screen>
  );
}

function Entries() {
  const colors = useThemeColors();
  const styles = useStyles();
  const actions = useGameActions();
  const logs = useDiaryLogs();
  const listRef = useTabScrollToTop<SectionList<DiaryEntry>>();
  const entries = useMemo(() => logs.data?.pages.flatMap(page => page.entries) ?? [], [logs.data]);
  const sections = useMemo(() => groupEntriesByMonth(entries).map(group => ({ title: group.label, key: group.key, data: group.entries })), [entries]);

  const loading = useLoadingHold(logs.isLoading);
  if (loading.hold) return <LoadingState label="Carregando diário…" visible={loading.visible} />;
  if (logs.isError) return <ErrorState message={logs.error.message} onRetry={() => void logs.refetch()} />;
  if (!entries.length) {
    return <EmptyState icon="book-outline" title="Seu diário está vazio" description="Toque em + ou em Registrar na ficha de um jogo." />;
  }
  return (
    <SectionList
      ref={listRef}
      sections={sections}
      keyExtractor={(entry: DiaryEntry) => entry.id}
      contentContainerStyle={styles.listContent}
      stickySectionHeadersEnabled={false}
      onEndReached={() => { if (logs.hasNextPage && !logs.isFetchingNextPage) void logs.fetchNextPage(); }}
      onEndReachedThreshold={0.5}
      refreshing={logs.isRefetching}
      onRefresh={() => void logs.refetch()}
      renderSectionHeader={({ section }) => <Text style={styles.monthHeader}>{section.title}</Text>}
      ListFooterComponent={logs.isFetchingNextPage ? <ActivityIndicator color={colors.violet400} style={styles.footer} /> : null}
      renderItem={({ item }) => {
        const day = parseDay(item.played_on);
        return (
          <Pressable
            onPress={() => actions.openLog(item.game, item)}
            onLongPress={() => actions.openMenu(item.game)}
            delayLongPress={350}
            accessibilityRole="button"
            accessibilityLabel={`${item.game.title}, ${day.getDate()}`}
            style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
          >
            <View style={styles.day}>
              <Text style={styles.dayNumber}>{day.getDate()}</Text>
              <Text style={styles.dayWeek}>{weekday.format(day).replace('.', '')}</Text>
            </View>
            <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.thumb} contentFit="cover" />
            <View style={styles.entryText}>
              <Text style={styles.entryTitle} numberOfLines={1}>{item.game.title}</Text>
              <View style={styles.entryMarks}>
                <Stars rating={item.rating} size={12} />
                {item.liked ? <Ionicons name="heart" size={12} color={colors.pink400} accessibilityLabel="Curti" /> : null}
                {item.replay ? <Ionicons name="repeat" size={13} color={colors.zinc400} accessibilityLabel="Rejogando" /> : null}
                {item.review ? <Ionicons name="reader-outline" size={13} color={colors.zinc400} accessibilityLabel="Com resenha" /> : null}
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function Shelves() {
  const colors = useThemeColors();
  const styles = useStyles();
  const shelves = useShelves();
  const listRef = useTabScrollToTop<FlatList<NonNullable<typeof shelves.data>[number]>>();
  const [status, setStatus, statusState] = usePersistentState<GameStatus>('clube-do-jogo:mobile:diary-shelf', 'playing');
  const { width } = useWindowDimensions();
  const grouped = useMemo(() => shelvesByStatus(shelves.data ?? []), [shelves.data]);
  const meta = gameStatusMeta(colors);
  const columns = width < 380 ? 3 : 4;
  const size = (Math.min(width, 640) - spacing.lg * 2 - spacing.sm * (columns - 1)) / columns;

  const loading = useLoadingHold(shelves.isLoading || !statusState.hydrated);
  if (loading.hold) return <LoadingState label="Carregando jogos…" visible={loading.visible} />;
  if (shelves.isError) return <ErrorState message={shelves.error.message} onRetry={() => void shelves.refetch()} />;
  const items = grouped[status];
  return (
    <View style={styles.flex}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsBar}>
        {GAME_STATUSES.map(value => (
          <Pressable
            key={value}
            onPress={() => setStatus(value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: status === value }}
            style={[styles.chip, status === value && styles.chipOn]}
          >
            <Ionicons name={meta[value].icon} size={14} color={status === value ? colors.violet300 : meta[value].color} />
            <Text style={[styles.chipLabel, status === value && styles.chipLabelOn]}>{meta[value].label}</Text>
            <Text style={styles.chipCount}>{grouped[value].length}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {items.length ? (
        <FlatList
          key={`${columns}:${status}`}
          ref={listRef}
          data={items}
          numColumns={columns}
          keyExtractor={item => item.game.id}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          refreshing={shelves.isRefetching}
          onRefresh={() => void shelves.refetch()}
          renderItem={({ item }) => (
            <GamePoster game={item.game} rating={item.rating} liked={item.liked} style={{ width: size }} />
          )}
        />
      ) : (
        <EmptyState icon={meta[status].icon} title={`Nada em ${meta[status].label}`} />
      )}
    </View>
  );
}

function Lists() {
  const styles = useStyles();
  const router = useRouter();
  const lists = useLists();
  const listRef = useTabScrollToTop<FlatList<NonNullable<typeof lists.data>[number]>>();
  const loading = useLoadingHold(lists.isLoading);
  if (loading.hold) return <LoadingState label="Carregando listas…" visible={loading.visible} />;
  if (lists.isError) return <ErrorState message={lists.error.message} onRetry={() => void lists.refetch()} />;
  if (!lists.data?.length) return <EmptyState icon="list-outline" title="Nenhuma lista" description="Crie uma pelo botão de lista na ficha de um jogo." />;
  return (
    <FlatList
      ref={listRef}
      data={lists.data}
      keyExtractor={list => list.id}
      contentContainerStyle={styles.listContent}
      refreshing={lists.isRefetching}
      onRefresh={() => void lists.refetch()}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push({ pathname: '/(app)/listas/[id]', params: { id: item.id } })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.listCard, pressed && styles.pressed]}
        >
          <View style={styles.listCovers}>
            {item.covers.slice(0, 5).map((game, index) => (
              <Image key={game.id} source={{ uri: gameCoverUrl(game.image_url) }} style={[styles.listCover, { marginLeft: index ? -18 : 0, zIndex: 5 - index }]} contentFit="cover" />
            ))}
          </View>
          <Text style={styles.entryTitle} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.muted}>{countGames(item.item_count)}</Text>
        </Pressable>
      )}
    />
  );
}

function Favorites() {
  const styles = useStyles();
  const favorites = useFavorites();
  const listRef = useTabScrollToTop<FlatList<NonNullable<typeof favorites.data>[number]>>();
  const { width } = useWindowDimensions();
  const columns = width < 380 ? 3 : 4;
  const size = (Math.min(width, 640) - spacing.lg * 2 - spacing.sm * (columns - 1)) / columns;
  const loading = useLoadingHold(favorites.isLoading);
  if (loading.hold) return <LoadingState label="Carregando favoritos…" visible={loading.visible} />;
  if (favorites.isError) return <ErrorState message={favorites.error.message} onRetry={() => void favorites.refetch()} />;
  if (!favorites.data?.length) return <EmptyState icon="heart-outline" title="Nenhum favorito" description="Toque no ♥ da ficha de um jogo." />;
  return (
    <FlatList
      key={columns}
      ref={listRef}
      data={favorites.data}
      numColumns={columns}
      keyExtractor={item => item.game.id}
      columnWrapperStyle={styles.gridRow}
      contentContainerStyle={styles.gridContent}
      renderItem={({ item }) => <GamePoster game={item.game} style={{ width: size }} />}
    />
  );
}

function GamePicker({ onPick }: { onPick: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const actions = useGameActions();
  const [draft, setDraft] = useState('');
  const search = useDebouncedValue(draft.trim(), 300);
  const results = useDiscoveryPages('popular', { search: search || undefined });
  const items = results.data?.pages.flatMap(page => page.items).slice(0, 30) ?? [];
  const pick = (game: DiaryGame) => {
    onPick();
    actions.openLog(game);
  };
  return (
    <View style={styles.picker}>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.zinc500} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Buscar jogo"
          placeholderTextColor={colors.zinc600}
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar jogo"
        />
      </View>
      {results.isLoading ? <LoadingState /> : null}
      <FlatList
        data={items}
        keyboardShouldPersistTaps="handled"
        keyExtractor={item => item.game.id}
        style={styles.pickerList}
        renderItem={({ item }) => (
          <Pressable onPress={() => pick(item.game)} accessibilityRole="button" style={({ pressed }) => [styles.pickerRow, pressed && styles.pressed]}>
            <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.thumb} contentFit="cover" />
            <View style={styles.entryText}>
              <Text style={styles.entryTitle} numberOfLines={1}>{item.game.title}</Text>
              {item.game.release_year ? <Text style={styles.muted}>{item.game.release_year}</Text> : null}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  pageTitle: { ...typography.h1, color: colors.foreground },
  addButton: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet500 },
  segmented: { marginHorizontal: spacing.lg, marginVertical: spacing.md },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.sm },
  monthHeader: { ...typography.tiny, color: colors.zinc500, marginTop: spacing.md, marginBottom: spacing.xs },
  footer: { paddingVertical: spacing.lg },
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  pressed: { opacity: 0.8 },
  day: { width: 34, alignItems: 'center' },
  dayNumber: { fontSize: 20, fontWeight: '800', color: colors.foreground, fontVariant: ['tabular-nums'] },
  dayWeek: { fontSize: 11, color: colors.zinc500 },
  thumb: { width: 40, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  entryText: { flex: 1, minWidth: 0, gap: 3 },
  entryTitle: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  entryMarks: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 14 },
  muted: { fontSize: 13, color: colors.zinc500 },
  chipsBar: { flexGrow: 0 },
  chips: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: spacing.md, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  chipOn: { borderColor: colors.violet400, backgroundColor: colors.surface },
  chipLabel: { fontSize: 13, fontWeight: '600', color: colors.zinc400 },
  chipLabelOn: { color: colors.violet300, fontWeight: '800' },
  chipCount: { fontSize: 12, color: colors.zinc500, fontVariant: ['tabular-nums'] },
  gridRow: { gap: spacing.sm },
  gridContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.md },
  listCard: { padding: spacing.md, borderRadius: radii.xl, backgroundColor: colors.surfaceSofter, borderWidth: 1, borderColor: colors.hairline, gap: 4 },
  listCovers: { flexDirection: 'row', marginBottom: spacing.sm },
  listCover: { width: 52, aspectRatio: 3 / 4, borderRadius: radii.sm, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.zinc900 },
  picker: { padding: spacing.lg, gap: spacing.md, minHeight: 420 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 44, borderRadius: radii.full, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceDeep },
  searchInput: { flex: 1, color: colors.foreground, fontSize: 15 },
  pickerList: { maxHeight: 460 },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
}));
