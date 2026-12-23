import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { useGameRegistros, useNoteTimes } from '@clube-do-jogo/client';
import { currentRating, cycleGameName, cycleTiming, GAME_STATUS_LABELS, gameCoverUrl, type ClubCycle, type CycleGame, type GameProgress, type GameStatus } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { notesHref, registrosHref } from '@/components/game-menu';
import type { RegistroGame } from '@/components/registro-store';
import { RegistroActions } from '@/components/registros';
import { go } from '@/lib/nav';
import { useColor, useDark } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { useCatalogSource } from '@/ui/catalog-image';
import { Card } from '@/ui/list';
import { Poster, usePosterRadius } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { alpha } from '../voting/tone';
import { ClubFaces } from './ProgressBits';

const POSTER_WIDTH = 112;

export function registroGameOf(game: CycleGame): RegistroGame {
  return { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null };
}

export function CycleActions({ game, onStatus }: { game: CycleGame; onStatus?: (status: GameStatus | null) => void }) {
  const mine = useGameRegistros(game.id).data;
  const noteCount = useNoteTimes(game.id).data?.length ?? 0;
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
      <View className="min-h-[3.25rem]">{mine ? <RegistroActions game={registroGameOf(game)} registros={mine} /> : null}</View>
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
          {noteCount ? <Text className="text-subhead tabular text-label-2">{noteCount}</Text> : null}
          <Icon name="chevron-right" size={16} color="label-3" />
        </Press>
      </View>
    </View>
  );
}

export function CycleHero({ game, cycle, past = false, artPending = false, rows, onOpenProgress, actions }: {
  game: CycleGame;
  cycle: ClubCycle;
  past?: boolean;
  artPending?: boolean;
  rows?: readonly GameProgress[];
  onOpenProgress?: () => void;
  actions?: ReactNode;
}) {
  const ring = useColor('surface-card');
  const posterRadius = usePosterRadius();
  const [broken, setBroken] = useState<string | null>(null);
  const screenshot = imageUrl(game.screenshot_urls?.[0]);
  const { width } = useWindowDimensions();
  const { source: shot, fallBack: shotFallBack } = useCatalogSource(screenshot, width);
  const art = screenshot === broken ? null : shot;
  const { source: poster, fallBack } = useCatalogSource(game.image_url ? imageUrl(gameCoverUrl(game.image_url)) : null, POSTER_WIDTH);
  const glow = art || poster;
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  const open = () => go(`/jogos/${game.id}`);
  return (
    <Card className="min-w-0">
      {glow ? <ArtGlow src={glow} onError={art ? undefined : fallBack} /> : null}
      {artPending ? <View style={styles.art} className="bg-fill-3" /> : null}
      {art ? (
        <Press feedback="none" label={game.title} onPress={open} accessible={false} importantForAccessibility="no-hide-descendants">
          <Image source={art} contentFit="cover" cachePolicy="memory-disk" onError={() => shotFallBack() || setBroken(screenshot)} style={styles.art} className="bg-fill-3" />
        </Press>
      ) : null}
      <View className="gap-4 p-4">
        <View className="flex-row gap-4">
          <View style={[{ borderRadius: posterRadius }, art || artPending ? [styles.posterLift, { boxShadow: `0 0 0 3px ${ring}` }] : null]} className="self-start">
            <Poster src={game.image_url} title={game.title} width={POSTER_WIDTH} onPress={open} />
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
    </Card>
  );
}

const GLOW_SOURCE = 64;
const GLOW_SCALE = 16;

function ArtGlow({ src, onError }: { src: string; onError?: () => void }) {
  const card = useColor('surface-card');
  const dark = useDark();
  const veil = dark ? alpha(card, 0) : alpha(card, 0.55);
  return (
    <View pointerEvents="none" style={styles.glow}>
      <View style={styles.glowArt}>
        <Image
          source={src}
          onError={onError}
          cachePolicy="memory-disk"
          blurRadius={6}
          contentFit="cover"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: GLOW_SOURCE,
            height: GLOW_SOURCE,
            marginLeft: -GLOW_SOURCE / 2,
            marginTop: -GLOW_SOURCE / 2,
            transform: [{ scale: GLOW_SCALE }],
            filter: 'saturate(1.5)',
          }}
        />
      </View>
      <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: `linear-gradient(to bottom, ${card} 0%, ${card} 25%, ${veil} 100%)` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  glowArt: { ...StyleSheet.absoluteFill, opacity: 0.26 },
  art: { width: '100%', aspectRatio: 5 / 2 },
  posterLift: { marginTop: -56 },
});
