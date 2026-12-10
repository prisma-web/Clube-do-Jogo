import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useGameRegistros } from '@clube-do-jogo/client';
import { currentRating, cycleGameName, cycleTiming, GAME_STATUS_LABELS, gameCoverUrl, type ClubCycle, type Game, type GameProgress, type GameStatus } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { notesHref, registrosHref } from '@/components/game-menu';
import type { RegistroGame } from '@/components/registro-store';
import { RegistroActions } from '@/components/registros';
import { go } from '@/lib/nav';
import { useColor } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Poster, usePosterRadius } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { ClubFaces } from './ProgressBits';

export function registroGameOf(game: Game): RegistroGame {
  return { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null };
}

export function CycleActions({ game, onStatus }: { game: Game; onStatus?: (status: GameStatus | null) => void }) {
  const mine = useGameRegistros(game.id).data;
  const status = mine?.status;
  const report = useRef(onStatus);
  useEffect(() => {
    report.current = onStatus;
  });
  useEffect(() => {
    if (status !== undefined) report.current?.(status);
  }, [status]);
  return (
    <View className="-mb-1.5 gap-1">
      <View className="min-h-11">{mine ? <RegistroActions game={registroGameOf(game)} registros={mine} /> : null}</View>
      <View className="flex-row items-center justify-between gap-4">
        {status && mine && mine.registros.length > 0 ? (
          <Press feedback="none" label={GAME_STATUS_LABELS[status]} onPress={() => go(registrosHref(game.id))} className="min-h-11 min-w-0 flex-row items-center gap-2">
            <Text numberOfLines={1} className="text-subhead font-medium">
              {GAME_STATUS_LABELS[status]}
            </Text>
            <Stars rating={currentRating(mine.registros)} size="sm" />
          </Press>
        ) : (
          <Text className="min-h-11 py-3 text-subhead font-medium">{status ? GAME_STATUS_LABELS[status] : ''}</Text>
        )}
        <Press feedback="none" label="Anotações" onPress={() => go(notesHref(game.id))} className="min-h-11 flex-row items-center gap-1">
          <Text className="text-subhead font-medium">Anotações</Text>
          <Icon name="chevron-right" size={16} color="label-3" />
        </Press>
      </View>
    </View>
  );
}

export function CycleHero({ game, cycle, past = false, rows, onOpenProgress, actions }: {
  game: Game;
  cycle: ClubCycle;
  past?: boolean;
  rows?: readonly GameProgress[];
  onOpenProgress?: () => void;
  actions?: ReactNode;
}) {
  const ring = useColor('surface-card');
  const posterRadius = usePosterRadius();
  const [broken, setBroken] = useState<string | null>(null);
  const screenshot = imageUrl(game.screenshot_urls?.[0]);
  const art = screenshot === broken ? null : screenshot;
  const glow = art || (game.image_url ? imageUrl(gameCoverUrl(game.image_url)) : null);
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  const open = () => go(`/jogos/${game.id}`);
  return (
    <View accessibilityLabel={`${name}: ${game.title}`} className="overflow-hidden rounded-card bg-surface-card">
      {glow ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow]}>
          <Image source={glow} blurRadius={40} contentFit="cover" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: `linear-gradient(to top, ${ring} 0%, transparent 75%)` }]} />
        </View>
      ) : null}
      {art ? (
        <Press feedback="none" label={game.title} onPress={open} accessible={false} importantForAccessibility="no-hide-descendants">
          <Image source={art} contentFit="cover" onError={() => setBroken(art)} style={styles.art} className="bg-fill-3" />
        </Press>
      ) : null}
      <View className="gap-4 p-4">
        <View className="flex-row gap-4">
          <View style={[{ borderRadius: posterRadius }, art ? [styles.posterLift, { boxShadow: `0 0 0 3px ${ring}` }] : null]} className="self-start">
            <Poster src={game.image_url} title={game.title} width={112} onPress={open} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-subhead text-label-2">{name}</Text>
            <Press feedback="none" label={game.title} onPress={open}>
              <Text accessibilityRole="header" display className="mt-0.5 text-title1">
                {game.title}
              </Text>
            </Press>
            {timing ? <Text className="mt-1 text-subhead font-medium tabular">{timing}</Text> : null}
          </View>
        </View>
        {actions}
        <View className="min-h-11">{rows && rows.length > 0 ? <ClubFaces rows={rows} onOpen={onOpenProgress} /> : null}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { opacity: 0.26 },
  art: { width: '100%', aspectRatio: 5 / 2 },
  posterLift: { marginTop: -56 },
});
