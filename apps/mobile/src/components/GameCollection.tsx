import { memo, useCallback, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { GAME_STATUS_LABELS, gameHref, openGameLabel } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { usePref } from '@/lib/prefs';
import { Icon, Press, Text } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { IconButton } from '@/ui/button';
import { CardRow, useCardRowLook, type CardRowLook } from '@/ui/card-rows';
import { holdList } from '@/ui/hold-list';
import { useFrame } from '@/ui/measure';
import { Poster } from '@/ui/media';
import type { MenuEntry } from '@/ui/overlayStore';
import { Stars } from '@/ui/rating';
import { PageList, type PageListProps } from '@/ui/screen';
import { sameCardProps } from './card-props';
import { GameCard, scoped, useGameCardMenu } from './GameCard';
import { statusIcons } from './game-icons';
import { GameMenuScope } from './game-menu';
import { collectionItems, type CollectionItem, type GameEntry, type GameView } from './collection-items';

export { collectionItems, type CollectionItem, type GameEntry, type GameView };

export function useGameView() {
  return usePref<GameView>('clube-do-jogo:explorar-view', 'grid');
}

const VIEWS: ReadonlyArray<{ value: GameView; label: string; icon: 'layout-grid' | 'list' }> = [
  { value: 'grid', label: 'Grade', icon: 'layout-grid' },
  { value: 'list', label: 'Lista', icon: 'list' },
];

export function GameDisplayMenu<S extends string>({ sort }: { sort?: { value: S; options: ReadonlyArray<readonly [S, string]>; onChange: (value: S) => void } }) {
  const [view, setView] = useGameView();
  const items: MenuEntry[] = [
    { label: 'Ver como' },
    ...VIEWS.map(({ value, label, icon }) => ({ title: label, icon, checked: value === view, onPress: () => setView(value) })),
    ...(sort ? ['-' as const, { label: 'Ordenar por' }, ...sort.options.map(([value, label]) => ({ title: label, checked: value === sort.value, onPress: () => sort.onChange(value) }))] : []),
  ];
  return <IconButton icon="sliders-horizontal" label={sort ? 'Ordem e exibição' : 'Exibição'} menu={items} menuOnTap />;
}

export function GameRowBody({ game, rank, note, meta, aside, rating }: Pick<GameEntry, 'game' | 'rank' | 'note' | 'meta' | 'aside' | 'rating'>) {
  return (
    <>
      {rank ? (
        <Text accessibilityLabel={`Posição ${rank}`} className="tabular w-6 shrink-0 text-center text-headline text-label-2">
          {rank}
        </Text>
      ) : null}
      <Poster src={game.image_url} title={game.title} thumb width={40} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-subhead font-medium">
          {game.title}
        </Text>
        <View className="mt-0.5 h-[1.125rem] min-w-0 flex-row items-center gap-2">
          {meta ? (
            <Text numberOfLines={1} className="text-footnote text-label-2">
              {meta}
            </Text>
          ) : meta === undefined && game.release_year ? (
            <Text className="tabular text-footnote text-label-2">{game.release_year}</Text>
          ) : null}
          {rating ? <Stars rating={rating} size="sm" /> : null}
          {aside}
        </View>
        {note ? (
          <Text numberOfLines={2} className="mt-0.5 text-footnote text-label-2">
            {note}
          </Text>
        ) : null}
      </View>
    </>
  );
}

type GameRowProps = GameEntry & { signedIn: boolean };

function GameRowView({ signedIn, ...entry }: GameRowProps) {
  const { game, extra, href, showStatus = true } = entry;
  const { status: known, menu, wheel } = useGameCardMenu(game, signedIn, extra);
  const { ref, onLayout, measure, get } = useFrame();
  const status = signedIn && showStatus ? known : null;
  return (
    <View className="flex-row items-center">
      <GestureDetector gesture={wheel}>
        <Press feedback="row" label={openGameLabel(game.title)} onPress={() => go(href ?? gameHref(game.id))} className="min-h-[67px] min-w-0 flex-1 flex-row items-center gap-3 py-1.5 pl-4 pr-12">
          <GameRowBody
            {...entry}
            aside={
              <>
                {entry.aside}
                {status ? (
                  <View accessibilityRole="image" accessibilityLabel={`Status: ${GAME_STATUS_LABELS[status]}`}>
                    <Icon name={statusIcons[status]} size={14} strokeWidth={2.4} color="label-2" />
                  </View>
                ) : null}
              </>
            }
          />
        </Press>
      </GestureDetector>
      {signedIn ? (
        <View ref={ref} onLayout={onLayout} collapsable={false} className="absolute right-1">
          <Press
            feedback="none"
            label={`Ações rápidas de ${game.title}`}
            onPress={() => {
              measure();
              const frame = get();
              const open = menu();
              if (frame && open) holdList.openFrom(open, frame);
            }}
            className="size-11 items-center justify-center rounded-full"
          >
            <Icon name="ellipsis" size={16} color="label-3" />
          </Press>
        </View>
      ) : null}
    </View>
  );
}

export const GameRow = memo(scoped(GameRowView), sameCardProps);

const GridRow = memo(function GridRow({ entries, signedIn }: { entries: readonly GameEntry[]; signedIn: boolean }) {
  return (
    <View className="flex-row gap-3 pb-4">
      {bounded(entries, 2).map(({ listKey, ...entry }) => (
        <GameCard key={listKey ?? entry.game.id} signedIn={signedIn} {...entry} />
      ))}
      {entries.length === 1 ? <View className="flex-1" /> : null}
    </View>
  );
});

function renderCollectionItem(item: CollectionItem, signedIn: boolean, look: CardRowLook) {
  if (item.type === 'grid') return <GridRow entries={item.entries} signedIn={signedIn} />;
  return (
    <CardRow look={look} first={item.first} last={item.last}>
      <GameRow signedIn={signedIn} {...item.entry} />
    </CardRow>
  );
}

export function useCollectionRenderer(signedIn: boolean) {
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  return useCallback(({ item }: { item: CollectionItem }) => renderCollectionItem(item, signedIn, { color, radius, edge }), [signedIn, color, radius, edge]);
}

export const collectionKey = (item: CollectionItem) => item.key;
export const collectionType = (item: CollectionItem) => item.type;

export type GameCollectionListProps = Omit<PageListProps<CollectionItem>, 'data' | 'renderItem' | 'keyExtractor' | 'getItemType'> & {
  entries: readonly GameEntry[];
  signedIn: boolean;
  view?: GameView;
  empty?: ReactNode;
};

export function GameCollectionList({ entries, signedIn, view: fixed, empty, ...props }: GameCollectionListProps) {
  const [chosen] = useGameView();
  const view = fixed ?? chosen;
  const render = useCollectionRenderer(signedIn);
  const data = useMemo(() => collectionItems(entries, view), [entries, view]);
  return (
    <GameMenuScope>
      <PageList data={data} renderItem={render} keyExtractor={collectionKey} getItemType={collectionType} ListEmptyComponent={empty ? <>{empty}</> : undefined} {...props} />
    </GameMenuScope>
  );
}
