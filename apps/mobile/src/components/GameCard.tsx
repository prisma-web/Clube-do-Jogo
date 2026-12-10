import type { ReactNode } from 'react';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, useGameMarks } from '@clube-do-jogo/client';
import { GAME_STATUS_LABELS, gameHref, openGameLabel, type GameRegistros } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { useRadius } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { holdList } from '@/ui/hold-list';
import { useHoldWheel } from '@/ui/hold-wheel';
import { useFrame } from '@/ui/measure';
import { Poster } from '@/ui/media';
import { statusIcons } from './game-icons';
import { useGameMenu, withExtras, type GameExtra, type GameMenuSubject } from './game-menu';
import type { RegistroGame } from './registro-store';

export function useGameSubject(game: RegistroGame, signedIn = true) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const marks = useGameMarks(signedIn);
  const registros = queryClient.getQueryData<GameRegistros>(keys.registros(session, game.id));
  const status = registros ? registros.status : (marks.status.get(game.id) ?? null);
  return {
    status,
    subject: (): GameMenuSubject => ({
      game,
      status: queryClient.getQueryData<GameRegistros>(keys.registros(session, game.id))?.status ?? marks.status.get(game.id) ?? null,
      favorite: queryClient.getQueryData<boolean>(keys.favorite(session, game.id)) ?? marks.favorites.has(game.id),
    }),
  };
}

export interface GameCardExtras {
  meta?: string | null;
  aside?: ReactNode;
  note?: string | null;
  rank?: number;
  showStatus?: boolean;
  extra?: readonly GameExtra[];
  href?: string;
}

export function GameCard({ game, signedIn, meta, aside, note, rank, showStatus = true, extra, href, more = true }: { game: RegistroGame; signedIn: boolean; more?: boolean } & GameCardExtras) {
  const baseMenu = useGameMenu();
  const menu = (subject: GameMenuSubject) => withExtras(baseMenu(subject), extra);
  const { status: known, subject } = useGameSubject(game, signedIn);
  const wheel = useHoldWheel(() => (signedIn ? menu(subject()) : null), { anchor: 'pointer', enabled: signedIn });
  const { ref: moreRef, onLayout: moreLayout, measure: moreMeasure, get: moreGet } = useFrame();
  const card = useRadius('card');
  const radius = Math.max(0, Math.min(12, card - 6));
  const status = signedIn && showStatus ? known : null;
  return (
    <View className="min-w-0 flex-1">
      <GestureDetector gesture={wheel}>
        <Press feedback="scale" label={openGameLabel(game.title)} onPress={() => go(href ?? gameHref(game.id))}>
          <View style={{ borderRadius: radius, overflow: 'hidden', elevation: 6, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 11, shadowOffset: { width: 0, height: 10 } }}>
            <Poster src={game.image_url} title={game.title} ratio={264 / 374} radius={radius} className="w-full" />
          </View>
          <View className={more ? 'pr-8 pt-2' : 'pt-2'}>
            <Text numberOfLines={2} android_hyphenationFrequency="none" textBreakStrategy="simple" className="text-footnote font-semibold leading-tight">
              {game.title}
            </Text>
            <View className="mt-0.5 min-h-4 flex-row items-center gap-2">
              {meta ? (
                <Text numberOfLines={1} className="text-caption text-label-2">
                  {meta}
                </Text>
              ) : meta === undefined && game.release_year ? (
                <Text className="tabular text-caption text-label-2">{game.release_year}</Text>
              ) : null}
              {aside}
            </View>
            {note ? (
              <Text numberOfLines={2} className="mt-1 text-caption text-label-2">
                {note}
              </Text>
            ) : null}
          </View>
        </Press>
      </GestureDetector>
      {rank ? (
        <View accessibilityLabel={`Posição ${rank}`} className="absolute left-1.5 top-1.5 size-6 items-center justify-center rounded-full bg-black/65">
          <Text className="tabular text-footnote font-semibold" color="#ffffff">
            {rank}
          </Text>
        </View>
      ) : null}
      {status ? (
        <View accessibilityRole="image" accessibilityLabel={`Status: ${GAME_STATUS_LABELS[status]}`} className="absolute right-1.5 top-1.5 size-6 items-center justify-center rounded-full bg-black/65">
          <Icon name={statusIcons[status]} size={14} strokeWidth={2.4} color="#ffffff" />
        </View>
      ) : null}
      {signedIn && more ? (
        <View ref={moreRef} onLayout={moreLayout} collapsable={false} className="absolute -right-0.5" style={{ bottom: 18 }}>
          <Press
            feedback="none"
            hitSlop={8}
            label={`Ações rápidas de ${game.title}`}
            onPress={() => {
              moreMeasure();
              const f = moreGet();
              if (f) holdList.openFrom(menu(subject()), f);
            }}
            className="size-7 items-center justify-center rounded-full"
          >
            <Icon name="ellipsis" size={16} color="label-3" />
          </Press>
        </View>
      ) : null}
    </View>
  );
}

export function GameGrid({ games, signedIn }: { games: readonly RegistroGame[]; signedIn: boolean }) {
  const rows: RegistroGame[][] = [];
  for (let i = 0; i < games.length; i += 2) rows.push(games.slice(i, i + 2));
  return (
    <View className="gap-4">
      {rows.map((row) => (
        <View key={row[0].id} className="flex-row gap-3">
          {row.map((g) => (
            <GameCard key={g.id} game={g} signedIn={signedIn} />
          ))}
          {row.length === 1 ? <View className="flex-1" /> : null}
        </View>
      ))}
    </View>
  );
}
