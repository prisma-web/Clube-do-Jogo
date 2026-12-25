import { memo, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useQueryClient } from '@tanstack/react-query';
import { cachedGameMarks, useClientSession, useShelfStatus } from '@clube-do-jogo/client';
import { GAME_STATUS_LABELS, openGameLabel } from '@clube-do-jogo/domain';
import { useRadius } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { holdList } from '@/ui/hold-list';
import { useHoldWheel } from '@/ui/hold-wheel';
import { useFrame } from '@/ui/measure';
import { Poster } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { statusIcons } from './game-icons';
import { useScopedGameMenu, withExtras, type GameExtra, type GameMenuSubject } from './game-menu';
import { sameCardProps } from './card-props';
import { useGameLink } from './links';
import type { RegistroGame } from './registro-store';

export interface GameCardExtras {
  meta?: string | null;
  aside?: ReactNode;
  rating?: number | null;
  note?: string | null;
  rank?: number;
  showStatus?: boolean;
  extra?: readonly GameExtra[];
  href?: string;
}

export function useGameCardMenu(game: RegistroGame, signedIn: boolean, extra?: readonly GameExtra[]) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const menuOf = useScopedGameMenu();
  const status = useShelfStatus(game.id, signedIn);
  const menu = () => withExtras(menuOf({ game, ...cachedGameMarks(queryClient, session, game.id) } satisfies GameMenuSubject), extra);
  const wheel = useHoldWheel(() => (signedIn ? menu() : null), { anchor: 'pointer', enabled: signedIn });
  return { status, menu, wheel };
}

const POSTER_FRAME: ViewStyle = { overflow: 'hidden', elevation: 6, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 11, shadowOffset: { width: 0, height: 10 } };

export type GameCardProps = { game: RegistroGame; signedIn: boolean; more?: boolean } & GameCardExtras;

function CardBody({ game, signedIn, meta, aside, rating, note, rank, showStatus = true, extra, href, more = true }: GameCardProps) {
  const { status: known, menu, wheel } = useGameCardMenu(game, signedIn, extra);
  const { ref: moreRef, onLayout: moreLayout, measure: moreMeasure, get: moreGet } = useFrame();
  const card = useRadius('card');
  const radius = Math.max(0, Math.min(12, card - 6));
  const status = signedIn && showStatus ? known : null;
  const link = useGameLink();
  return (
    <View className="min-w-0 flex-1">
      <GestureDetector gesture={wheel}>
        <Press feedback="scale" label={openGameLabel(game.title)} {...link(game, href)}>
          <View style={[POSTER_FRAME, { borderRadius: radius }]}>
            <Poster src={game.image_url} title={game.title} ratio={264 / 374} radius={radius} className="w-full" />
          </View>
          <View className={more ? 'pr-8 pt-2' : 'pt-2'}>
            <Text numberOfLines={2} android_hyphenationFrequency="none" textBreakStrategy="simple" className="text-footnote font-semibold leading-tight">
              {game.title}
            </Text>
            <View className="mt-0.5 min-h-4 flex-row flex-wrap items-center gap-x-2 gap-y-0.5">
              {meta ? (
                <Text numberOfLines={1} className="text-caption text-label-2">
                  {meta}
                </Text>
              ) : meta === undefined && game.release_year ? (
                <Text className="tabular text-caption text-label-2">{game.release_year}</Text>
              ) : null}
              {rating ? <Stars rating={rating} size="sm" /> : null}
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
              const frame = moreGet();
              const open = menu();
              if (frame && open) holdList.openFrom(open, frame);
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

export const GameCard = memo(CardBody, sameCardProps);
