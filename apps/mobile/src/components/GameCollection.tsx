import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { GAME_STATUS_LABELS, gameHref, openGameLabel } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { usePref } from '@/lib/prefs';
import { Icon, Press, Text } from '@/ui/base';
import { IconButton } from '@/ui/button';
import { holdList } from '@/ui/hold-list';
import { useHoldWheel } from '@/ui/hold-wheel';
import { useFrame } from '@/ui/measure';
import { Poster } from '@/ui/media';
import type { MenuEntry } from '@/ui/overlayStore';
import { Card } from '@/ui/list';
import { useRevealCount } from '@/ui/page-entry';
import { GameCard, useGameSubject, type GameCardExtras } from './GameCard';
import { statusIcons } from './game-icons';
import { useGameMenu, withExtras, type GameMenuSubject } from './game-menu';
import type { RegistroGame } from './registro-store';

export type GameView = 'grid' | 'list';

export function useGameView() {
  return usePref<GameView>('clube-do-jogo:explorar-view', 'grid');
}

export interface GameEntry extends GameCardExtras {
  game: RegistroGame;
  listKey?: string;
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

export function GameRowBody({ game, rank, note, meta, aside }: Pick<GameEntry, 'game' | 'rank' | 'note' | 'meta' | 'aside'>) {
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

function GameRow({ entry, signedIn }: { entry: GameEntry; signedIn: boolean }) {
  const { game, extra, href, showStatus = true } = entry;
  const baseMenu = useGameMenu();
  const menu = (subject: GameMenuSubject) => withExtras(baseMenu(subject), extra);
  const { status: known, subject } = useGameSubject(game, signedIn);
  const wheel = useHoldWheel(() => (signedIn ? menu(subject()) : null), { anchor: 'pointer', enabled: signedIn });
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
              if (frame) holdList.openFrom(menu(subject()), frame);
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

export function GameCollection({ entries, signedIn, view: fixed }: { entries: readonly GameEntry[]; signedIn: boolean; view?: GameView }) {
  const [chosen] = useGameView();
  const view = fixed ?? chosen;
  const revealed = useRevealCount(entries.length);
  const shown = entries.slice(0, revealed);
  if (view === 'list')
    return (
      <Card>
        {shown.map((entry, index) => (
          <View key={entry.listKey ?? entry.game.id}>
            {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
            <GameRow entry={entry} signedIn={signedIn} />
          </View>
        ))}
      </Card>
    );
  const rows: GameEntry[][] = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));
  return (
    <View className="gap-4">
      {rows.map((row) => (
        <View key={row[0].listKey ?? row[0].game.id} className="flex-row gap-3">
          {row.map(({ listKey, ...entry }) => (
            <GameCard key={listKey ?? entry.game.id} signedIn={signedIn} {...entry} />
          ))}
          {row.length === 1 ? <View className="flex-1" /> : null}
        </View>
      ))}
    </View>
  );
}
