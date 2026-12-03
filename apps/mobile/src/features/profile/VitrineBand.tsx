import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import {
  DEFAULT_FRAMING,
  automaticCover,
  backdropLeans,
  backdropLeavesGaps,
  backdropFraming,
  backdropGames,
  isFavoriteHidden,
  type BackdropFraming,
  type BackdropTone,
} from '@clube-do-jogo/domain';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { Fade } from '@/components/Fade';
import { FilterView } from '@/features/themes/FilterView';
import { useNativeTheme, useThemeColors } from '@/theme';
import { useDiaryLogs, useFavorites, useProfileShowcase } from '@/state/diary-queries';
import { useProfile } from '@/state/profile-queries';
import {
  VITRINE_COVER_SIZE,
  VITRINE_HEIGHT,
  coverTransform,
  vitrineBand,
  vitrinePanels,
  type Size,
  type VitrineEdge,
  type VitrinePanelGeometry,
} from './vitrine-geometry';

export interface VitrineGame {
  id: string;
  title: string;
  image_url: string | null;
}

export interface LiveFraming extends BackdropFraming {
  id: string | null;
}

export function useVitrineData(userId: string) {
  const favorites = useFavorites(userId);
  const showcase = useProfileShowcase(userId);
  const logs = useDiaryLogs(userId);
  const profile = useProfile(userId);
  const entries = useMemo(() => favorites.data ?? [], [favorites.data]);
  const played = useMemo<VitrineGame[]>(
    () => [...(logs.data?.pages[0]?.entries ?? []), ...(profile.data?.library ?? [])].map(entry => entry.game),
    [logs.data, profile.data],
  );
  const games = useMemo(
    () => backdropGames<VitrineGame>(
      showcase.data?.gameIds,
      [...entries.map(entry => entry.game), ...(showcase.data?.games ?? [])],
      automaticCover<VitrineGame>(entries, played),
    ),
    [entries, played, showcase.data],
  );
  const hand = useMemo(() => entries.filter(entry => !isFavoriteHidden(entry)).map(entry => entry.game), [entries]);
  const settled = !favorites.isLoading && !showcase.isLoading && (games.length > 0 || (!logs.isLoading && !profile.isLoading));
  const loaded = Boolean(favorites.data && showcase.data);
  return {
    favorites: entries,
    options: entries.length ? entries.map(entry => entry.game) : played,
    showcase: showcase.data,
    hand,
    games,
    settled,
    editable: settled && loaded,
    failed: [favorites, showcase].some(query => !query.data && !query.isFetching && (query.isError || query.isPaused)),
    retry: () => {
      if (!favorites.data) void favorites.refetch();
      if (!showcase.data) void showcase.refetch();
    },
  };
}

export function framingMap(games: readonly VitrineGame[], stored: unknown): Record<string, BackdropFraming> {
  return Object.fromEntries(games.map(game => [game.id, backdropFraming(stored, game.id)]));
}

export function toneColor(tone: BackdropTone, accent: string) {
  return tone.key === 'accent' ? accent : `hsl(${tone.hue}, ${tone.saturation}%, 50%)`;
}

export function VitrineBand({ seed, games, framing, tone, intensity, width, live, selectedId, revealOnLoad = true, blank = false, onSizes, children }: {
  seed: string;
  games: readonly VitrineGame[];
  framing: Readonly<Record<string, BackdropFraming>>;
  tone: BackdropTone;
  intensity: number;
  width: number;
  live?: SharedValue<LiveFraming>;
  selectedId?: string | null;
  revealOnLoad?: boolean;
  blank?: boolean;
  onSizes?: (sizes: Record<string, Size>) => void;
  children?: ReactNode;
}) {
  const colors = useThemeColors();
  const theme = useNativeTheme();
  const urls = games.map(game => gameCoverUrl(game.image_url));
  const geometry = useMemo(() => vitrinePanels(vitrineBand(backdropLeans(games.length, seed), width)), [games.length, seed, width]);
  const [sizes, setSizes] = useState<Record<string, Size | 'failed'>>({});
  const ready = urls.every(url => sizes[url]);
  const reveal = useSharedValue(revealOnLoad ? 0 : 1);
  const urlKey = urls.join('\n');
  const firstArrival = useMemo(() => urlKey.split('\n').some(url => imageArrival(url).transition > 0), [urlKey]);

  useEffect(() => {
    if (!revealOnLoad || !ready || !games.length) return;
    reveal.set(theme.reduceMotion || !firstArrival ? 1 : withTiming(1, { duration: 400 }));
  }, [firstArrival, games.length, ready, reveal, revealOnLoad, theme.reduceMotion]);

  useEffect(() => {
    if (!onSizes) return;
    const known: Record<string, Size> = {};
    for (const [url, size] of Object.entries(sizes)) if (size !== 'failed') known[url] = size;
    onSizes(known);
  }, [onSizes, sizes]);

  const onSize = useCallback((url: string, size: Size | 'failed') => {
    setSizes(current => (current[url] ? current : { ...current, [url]: size }));
  }, [setSizes]);

  const revealStyle = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const tinted = (tone.saturation > 0 || tone.key === 'accent') && intensity > 0;
  const tint = toneColor(tone, colors.violet400);

  return (
    <View style={[styles.band, { width, backgroundColor: colors.surface }]}>
      {games.length ? (
        <Animated.View style={[StyleSheet.absoluteFill, revealStyle]}>
          {games.map((game, index) => {
            const known = sizes[urls[index]];
            return (
              <Panel
                key={`${index}-${game.id}`}
                id={game.id}
                url={urls[index]}
                geometry={geometry[index]}
                bandWidth={width}
                image={known && known !== 'failed' ? known : VITRINE_COVER_SIZE}
                framing={framing[game.id] ?? DEFAULT_FRAMING}
                live={live}
                dimmed={Boolean(selectedId) && selectedId !== game.id}
                depth={tone.depth}
                tint={tinted ? tint : null}
                tintOpacity={intensity / 100}
                onSize={onSize}
              />
            );
          })}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, opacity: 0.22 }]} />
          {theme.isLight ? <View style={[StyleSheet.absoluteFill, styles.lightWash]} /> : null}
          <View style={[StyleSheet.absoluteFill, theme.isLight ? styles.vignetteLight : styles.vignette]} />
        </Animated.View>
      ) : blank ? (
        <>
          <BlankPanels seed={seed} width={width} tint={tone.saturation > 0 || tone.key === 'accent' ? tint : 'hsl(0, 0%, 50%)'} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, opacity: 0.22 }]} />
          {theme.isLight ? <View style={[StyleSheet.absoluteFill, styles.lightWash]} /> : null}
        </>
      ) : null}
      <Fade color={colors.background} height={96} />
      {children}
    </View>
  );
}

const BLANK_SHADES = [0.42, 0.7, 0.52, 0.85, 0.46];

function BlankPanels({ seed, width, tint }: { seed: string; width: number; tint: string }) {
  const panels = vitrinePanels(vitrineBand(backdropLeans(BLANK_SHADES.length, seed), width));
  return panels.map((panel, index) => (
    <View key={index} style={StyleSheet.absoluteFill} pointerEvents="none">
      <EdgeClip edge={panel.left} side="left" bandWidth={width}>
        <EdgeClip edge={panel.right} side="right" bandWidth={width}>
          <View style={[styles.box, styles.blank, { left: panel.boxLeft, width: panel.boxWidth }]}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: BLANK_SHADES[index] }]} />
            <View style={[StyleSheet.absoluteFill, styles.blankShade]} />
          </View>
        </EdgeClip>
      </EdgeClip>
    </View>
  ));
}

function Panel({ id, url, geometry, bandWidth, image, framing, live, dimmed, depth, tint, tintOpacity, onSize }: {
  id: string;
  url: string;
  geometry: VitrinePanelGeometry;
  bandWidth: number;
  image: Size;
  framing: BackdropFraming;
  live?: SharedValue<LiveFraming>;
  dimmed: boolean;
  depth: number;
  tint: string | null;
  tintOpacity: number;
  onSize: (url: string, size: Size | 'failed') => void;
}) {
  const box = { width: geometry.boxWidth, height: VITRINE_HEIGHT, slot: geometry.slot };
  const base = coverTransform(box, image, framing);
  const imageStyle = useAnimatedStyle(() => {
    const current = live && live.value.id === id ? live.value : framing;
    const cover = coverTransform(box, image, current);
    return { transform: [{ translateX: cover.translateX }, { translateY: cover.translateY }, { scale: cover.scale }] };
  });
  return (
    <View style={[StyleSheet.absoluteFill, dimmed && styles.dimmed]} pointerEvents="none">
      <EdgeClip edge={geometry.left} side="left" bandWidth={bandWidth}>
        <EdgeClip edge={geometry.right} side="right" bandWidth={bandWidth}>
          <View style={[styles.box, { left: geometry.boxLeft, width: geometry.boxWidth }]}>
            <FilterView filter={[{ grayscale: 1 }, { brightness: 0.9 * depth }, { contrast: 1.3 }]} style={StyleSheet.absoluteFill}>
              {live || backdropLeavesGaps(framing.zoom) ? (
                <Image source={{ uri: url }} style={styles.fill} contentFit="cover" blurRadius={12} />
              ) : null}
              <Animated.View style={[styles.imageFrame, { width: base.width, height: base.height }, imageStyle]}>
                <Image
                  source={{ uri: url }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  onLoad={event => onSize(url, { width: event.source.width, height: event.source.height })}
                  onDisplay={imageArrival(url).onDisplay}
                  onError={() => onSize(url, 'failed')}
                />
              </Animated.View>
            </FilterView>
            {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: tintOpacity, mixBlendMode: 'color' }]} /> : null}
            <View style={[StyleSheet.absoluteFill, styles.lighten]} />
            <View style={[StyleSheet.absoluteFill, styles.panelVignette]} />
          </View>
        </EdgeClip>
      </EdgeClip>
    </View>
  );
}

function EdgeClip({ edge, side, bandWidth, children }: { edge: VitrineEdge | null; side: 'left' | 'right'; bandWidth: number; children: ReactNode }) {
  if (!edge) return <>{children}</>;
  const span = bandWidth * 3;
  const left = side === 'left' ? edge.x : edge.x - span;
  return (
    <View style={[styles.clip, { left, width: span, transform: [{ skewX: `${edge.skewDeg}deg` }] }]}>
      <View style={[styles.clip, { left: -left, width: bandWidth, transform: [{ skewX: `${-edge.skewDeg}deg` }] }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { height: VITRINE_HEIGHT, overflow: 'hidden' },
  clip: { position: 'absolute', top: 0, height: VITRINE_HEIGHT, overflow: 'hidden' },
  box: { position: 'absolute', top: 0, height: VITRINE_HEIGHT, overflow: 'hidden', isolation: 'isolate' },
  imageFrame: { position: 'absolute', left: 0, top: 0, boxShadow: '0 0 28px rgba(0,0,0,0.7)' },
  fill: { ...StyleSheet.absoluteFill, opacity: 0.55 },
  blank: { backgroundColor: 'hsl(198, 20%, 9%)' },
  blankShade: { experimental_backgroundImage: 'linear-gradient(160deg, transparent, rgba(0,0,0,0.55) 85%)' },
  lighten: { backgroundColor: 'hsl(198, 50%, 9%)', mixBlendMode: 'lighten' },
  panelVignette: { experimental_backgroundImage: 'radial-gradient(ellipse 70% 65% at 50% 45%, transparent 40%, rgba(0,0,0,0.6))' },
  lightWash: { backgroundColor: 'rgba(255,255,255,0.5)' },
  vignette: { experimental_backgroundImage: 'radial-gradient(ellipse at 50% 40%, transparent 45%, rgba(0,0,0,0.6) 100%)' },
  vignetteLight: { experimental_backgroundImage: 'radial-gradient(ellipse at 50% 40%, transparent 45%, rgba(0,0,0,0.12) 100%)' },
  dimmed: { opacity: 0.55 },
});
