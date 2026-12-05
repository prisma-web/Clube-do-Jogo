import { useCallback, type Ref } from 'react';
import { FlatList, Pressable, View, useWindowDimensions, type FlatListProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useGameActions } from '@/features/diary/game-actions-context';
import { useScrollBottomSpace } from '@/hooks/use-scroll-bottom-space';
import { useGameView } from '@/hooks/use-game-view';
import type { DiaryGame } from '@/state/diary-queries';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { GameCard, type GameItem, type GameItemHandlers } from './GameCard';
import { GameListRow } from './GameListRow';
import { gameCardWidth, gameColumns } from './game-grid-core';

export function useGameHandlers(): Required<GameItemHandlers> {
  const { push } = useRouter();
  const { openMenu } = useGameActions();
  const onPress = useCallback((game: DiaryGame) => push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } }), [push]);
  const onMenu = useCallback((game: DiaryGame) => openMenu(game), [openMenu]);
  return { onPress, onMenu };
}

export function GameViewToggle() {
  const colors = useThemeColors();
  const styles = useStyles();
  const [view, setView] = useGameView();
  const next = view === 'grid' ? 'list' : 'grid';
  return (
    <Pressable
      onPress={() => setView(next)}
      accessibilityRole="button"
      accessibilityLabel={next === 'list' ? 'Ver em lista' : 'Ver em grade'}
      style={pressedStyle(styles.toggle)}
    >
      <Ionicons name={next === 'list' ? 'list' : 'grid-outline'} size={20} color={colors.zinc300} />
    </Pressable>
  );
}

type ListProps = Omit<FlatListProps<GameItem>, 'data' | 'renderItem' | 'numColumns' | 'keyExtractor' | 'columnWrapperStyle'>;

const itemKey = (item: GameItem) => item.key ?? item.game.id;

export function GameCollection({ items, listRef, onPress, onMenu, contentContainerStyle, ...list }: ListProps & GameItemHandlers & {
  items: readonly GameItem[];
  listRef?: Ref<FlatList<GameItem>>;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const [view, , { hydrated }] = useGameView();
  const paddingBottom = useScrollBottomSpace();
  const inner = width - spacing.lg * 2;
  const columns = view === 'grid' ? gameColumns(inner) : 1;
  const cardWidth = gameCardWidth(inner, spacing.md);
  const renderItem = useCallback(({ item }: { item: GameItem }) => {
    const { key: _key, ...game } = item;
    return view === 'grid'
      ? <GameCard {...game} width={cardWidth} onPress={onPress} onMenu={onMenu} />
      : <GameListRow {...game} onPress={onPress} onMenu={onMenu} />;
  }, [cardWidth, onMenu, onPress, view]);
  if (!hydrated) return null;
  return (
    <FlatList
      key={`${view}:${columns}`}
      ref={listRef}
      style={styles.list}
      initialNumToRender={view === 'grid' ? 3 : 11}
      maxToRenderPerBatch={view === 'grid' ? 2 : 8}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      {...list}
      data={items as GameItem[]}
      numColumns={columns}
      keyExtractor={itemKey}
      columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
      contentContainerStyle={[styles.content, { paddingBottom }, contentContainerStyle]}
      renderItem={renderItem}
    />
  );
}

export function GamePreview({ items, onPress, onMenu }: GameItemHandlers & { items: readonly GameItem[] }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const [view] = useGameView();
  if (view === 'list') {
    return <View>{items.map(({ key, ...item }) => <GameListRow key={key ?? item.game.id} {...item} onPress={onPress} onMenu={onMenu} />)}</View>;
  }
  const inner = width - spacing.lg * 2;
  const cardWidth = gameCardWidth(inner, spacing.md);
  return (
    <View style={styles.preview}>
      {items.map(({ key, ...item }) => <GameCard key={key ?? item.game.id} {...item} width={cardWidth} onPress={onPress} onMenu={onMenu} />)}
    </View>
  );
}

const useStyles = themedStyles(() => ({
  list: { flex: 1 },
  content: { paddingHorizontal: spacing.lg },
  gridRow: { gap: spacing.md, marginBottom: spacing.lg },
  preview: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.lg },
  toggle: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
}));
