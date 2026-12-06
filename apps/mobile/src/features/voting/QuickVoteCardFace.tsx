import { memo, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  gameCardFacts,
  quickCardGenreHue,
  quickCardStyle,
  quickCardTitle,
  type GameCardFacts,
  type QuickCardLayout,
  type QuickCardTitleSize,
  type RankingItem,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { enamel, foilPaint, genreTagPaint, hoursLabel, type FoilLayer } from './card-paint';
import { cardTextures, CardShell, FoilLayerView, FoilStack, Glare, Lettered, type Tilt } from './CardSurface';

export type CardArt = { kind: 'pending' } | { kind: 'ready'; layout: QuickCardLayout; ratio: number };

export const QUICK_CARD_HEIGHT_RATIO = 88 / 63;

const TITLE_SIZE: Record<QuickCardTitleSize, number> = { s: 0.082, m: 0.07, l: 0.06, xl: 0.051 };
const GEM_CANVAS = { width: 470, height: 280, x: 30, y: 20, w: 410 };
const REFLECTION_SLICES = 6;

export function cardAccessibilityLabel(item: RankingItem): string {
  const facts = gameCardFacts(item.game);
  const platforms = facts.platforms.join(', ') + (facts.morePlatforms ? ` e mais ${facts.morePlatforms}` : '');
  return [item.game.title, facts.year, facts.genres.join(', '), platforms, facts.hours ? hoursLabel(facts.hours) : null]
    .filter(Boolean)
    .join('. ');
}

function YearGem({ year, hue, gold, unit }: { year: number; hue: number; gold: boolean; unit: number }) {
  const scale = (unit * 20.5) / GEM_CANVAS.w;
  const paint = enamel(hue, gold);
  const box = { position: 'absolute' as const, left: -GEM_CANVAS.x * scale, top: -GEM_CANVAS.y * scale, width: GEM_CANVAS.width * scale, height: GEM_CANVAS.height * scale };
  return (
    <View style={{ width: unit * 20.5, height: unit * 10, marginTop: unit * 0.3, alignItems: 'center', justifyContent: 'center' }}>
      <Image source={gold ? cardTextures.gemRimGold : cardTextures.gemRimSilver} style={box} contentFit="fill" transition={0} />
      <Image source={cardTextures.gemFill} style={box} contentFit="fill" tintColor={paint.low} transition={0} />
      <Image source={cardTextures.gemGlow} style={box} contentFit="fill" tintColor={paint.high} transition={0} />
      <Image source={cardTextures.gemShine} style={box} contentFit="fill" transition={0} />
      <Lettered size={unit * 5.5} numberOfLines={1} style={styles.year}>{String(year)}</Lettered>
    </View>
  );
}

function GenreTag({ genre, unit }: { genre: string; unit: number }) {
  const paint = useMemo(() => genreTagPaint(quickCardGenreHue(genre)), [genre]);
  return (
    <View
      style={{
        transform: [{ skewX: '-12deg' }],
        borderRadius: unit * 0.9,
        paddingTop: unit * 1.25,
        paddingBottom: unit * 1.35,
        paddingHorizontal: unit * 2.8,
        experimental_backgroundImage: paint.fill,
        boxShadow: `inset 0 1px 0 ${paint.edge}, inset 0 -1px 0 rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.6), 0 ${unit * 0.9}px ${unit * 1.8}px -${unit * 0.3}px rgba(0,0,0,0.65)`,
        maxWidth: '100%',
      }}
    >
      <Text
        numberOfLines={1}
        style={[styles.genre, { fontSize: unit * 3.4, transform: [{ skewX: '12deg' }], textShadowOffset: { width: 0, height: unit * 0.3 } }]}
      >
        {genre}
      </Text>
    </View>
  );
}

function ConsoleLine({ facts, gold, unit }: { facts: GameCardFacts; gold: boolean; unit: number }) {
  const [rows, setRows] = useState<Readonly<Record<number, number>>>({});
  const place = (index: number) => (event: LayoutChangeEvent) => {
    const y = Math.round(event.nativeEvent.layout.y);
    setRows(current => (current[index] === y ? current : { ...current, [index]: y }));
  };
  const size = unit * 3.3;
  return (
    <View style={[styles.consoles, { rowGap: unit, columnGap: unit * 1.9 }]}>
      <Ionicons name="game-controller-outline" size={unit * 4.6} color="#ffffff" style={styles.glyph} />
      {facts.platforms.map((platform, index) => (
        <View key={platform} style={styles.consoleItem} onLayout={place(index)}>
          {index > 0 ? (
            <View
              style={[
                styles.sep,
                { width: unit * 1.1, height: unit * 1.1, marginRight: unit * 1.9, boxShadow: `0 0 0 ${unit * 0.32}px rgba(0,0,0,0.6)` },
                rows[index] !== undefined && rows[index] !== rows[index - 1] && styles.hidden,
              ]}
            />
          ) : null}
          <Lettered size={size} numberOfLines={1} style={styles.console}>{platform.toUpperCase()}</Lettered>
        </View>
      ))}
      {facts.morePlatforms ? (
        <View style={[styles.coin, gold && styles.coinGold, { paddingTop: unit * 0.7, paddingBottom: unit * 0.8, paddingHorizontal: unit * 1.7, boxShadow: `0 0 0 1px rgba(0,0,0,0.6), inset 0 -1px 0 rgba(0,0,0,0.25), 0 ${unit * 0.6}px ${unit * 1.2}px rgba(0,0,0,0.5)` }]}>
          <Text style={[styles.coinLabel, { fontSize: unit * 3.1 }]}>+{facts.morePlatforms}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Lettering({ item, facts, gold, hue, unit, onStage }: {
  item: RankingItem;
  facts: GameCardFacts;
  gold: boolean;
  hue: number;
  unit: number;
  onStage?: (event: LayoutChangeEvent) => void;
}) {
  const title = quickCardTitle(item.game.title);
  return (
    <View style={styles.content} pointerEvents="none">
      <View style={[styles.top, { gap: unit * 3.2, paddingTop: unit * 4.4, paddingRight: unit * 4.2, paddingLeft: unit * 5 }]}>
        <View style={styles.titleBox}>
          <Lettered
            size={unit * 100 * TITLE_SIZE[title.size]}
            numberOfLines={3}
            outline={0}
            color={gold ? '#fff1c4' : '#ffffff'}
            style={[styles.title, { lineHeight: unit * 100 * TITLE_SIZE[title.size] * (title.size === 'xl' ? 1.1 : 1.07) }]}
          >
            {title.text}
          </Lettered>
        </View>
        {facts.year !== null ? <YearGem year={facts.year} hue={hue} gold={gold} unit={unit} /> : null}
      </View>
      <View style={styles.stage} onLayout={onStage} />
      <View style={[styles.bottom, { gap: unit * 2.6, paddingRight: unit * 4.2, paddingBottom: unit * 5, paddingLeft: unit * 5 }]}>
        {facts.genres.length ? (
          <View style={[styles.genres, { rowGap: unit * 1.8, columnGap: unit * 2.4, paddingLeft: unit * 0.8 }]}>
            {facts.genres.map(genre => <GenreTag key={genre} genre={genre} unit={unit} />)}
          </View>
        ) : null}
        {facts.platforms.length ? <ConsoleLine facts={facts} gold={gold} unit={unit} /> : null}
        {facts.hours !== null ? <Lettered size={unit * 3.3} style={styles.console}>{hoursLabel(facts.hours)}</Lettered> : null}
      </View>
    </View>
  );
}

function FrameBand({ layers, width, height, unit, tilt }: { layers: readonly FoilLayer[]; width: number; height: number; unit: number; tilt: Tilt | null }) {
  const band = unit * 3.4;
  const strips = [
    { left: 0, top: 0, width, height: band },
    { left: 0, top: height - band, width, height: band },
    { left: 0, top: band, width: band, height: height - band * 2 },
    { left: width - band, top: band, width: band, height: height - band * 2 },
  ];
  return (
    <>
      {layers.map((layer, index) => (
        <View key={index} pointerEvents="none" style={[StyleSheet.absoluteFill, { mixBlendMode: layer.blend }]}>
          {strips.map(strip => (
            <View key={`${strip.left}:${strip.top}`} style={[styles.strip, strip]}>
              <FoilLayerView layer={{ ...layer, blend: 'normal' }} width={width} height={height} tilt={tilt} offsetX={strip.left} offsetY={strip.top} />
            </View>
          ))}
        </View>
      ))}
      <View pointerEvents="none" style={[styles.bandLine, { left: band, top: band, right: band, bottom: band, borderRadius: unit * 2.6 }]} />
    </>
  );
}

function Window({ uri, ratio, bleed, stage, unit }: { uri: string; ratio: number; bleed: boolean; stage: { x: number; y: number; width: number; height: number }; unit: number }) {
  const room = stage.height - unit * 5;
  const width = Math.min(stage.width, room * 0.84 * ratio);
  const height = width / ratio;
  const left = stage.x + (stage.width - width) / 2;
  const top = stage.y + (room - height) / 2;
  const radius = bleed ? 0 : unit * 2.6;
  const slice = (height * 0.42) / REFLECTION_SLICES;
  return (
    <View pointerEvents="none" style={[styles.window, { left, top, width, height }]}>
      {Array.from({ length: REFLECTION_SLICES }, (_, index) => {
        const at = (index + 0.5) / REFLECTION_SLICES;
        const fade = at < 1 / 3 ? 1 - at * 1.8 : 0.4 * (1 - (at - 1 / 3) * 1.5);
        return (
          <View key={index} style={[styles.reflectSlice, { top: height + index * slice, height: slice, opacity: 0.34 * fade }]}>
            <Image source={{ uri }} style={{ position: 'absolute', left: 0, width, height, top: -index * slice, transform: [{ scaleY: -1 }] }} contentFit="cover" transition={0} />
          </View>
        );
      })}
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: bleed ? `0 ${unit * 2}px ${unit * 5}px -${unit * 1.5}px rgba(0,0,0,0.8)` : `0 0 0 1px rgba(255,255,255,0.28), 0 ${unit * 2}px ${unit * 5}px -${unit * 1.2}px rgba(0,0,0,0.85)` }]} />
      <Image source={{ uri }} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} contentFit="cover" transition={0} />
      {bleed ? (
        <>
          <View style={[styles.bleedLine, { top: 0 }]} />
          <View style={[styles.bleedLine, { bottom: 0 }]} />
        </>
      ) : null}
    </View>
  );
}

export const QuickVoteCardFace = memo(function QuickVoteCardFace({ item, layout, ratio, width, tilt, foil = true }: {
  item: RankingItem;
  layout: QuickCardLayout;
  ratio: number;
  width: number;
  tilt: Tilt | null;
  foil?: boolean;
}) {
  const height = width * QUICK_CARD_HEIGHT_RATIO;
  const unit = width / 100;
  const style = quickCardStyle(item.game.id);
  const paint = useMemo(() => foilPaint(style.foil, style.seed, layout), [layout, style.foil, style.seed]);
  const facts = gameCardFacts(item.game);
  const cover = gameCoverUrl(item.game.image_url);
  const [stage, setStage] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const onStage = layout === 'full' ? undefined : (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout;
    setStage(current => (current && current.y === next.y && current.height === next.height && current.width === next.width ? current : next));
  };

  return (
    <CardShell width={width} height={height} edge={paint.edge} tilt={tilt}>
      {layout === 'full' ? (
        <>
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ left: '50%', top: '40%' }} transition={0} />
          {foil && paint.band.length ? <FrameBand layers={paint.band} width={width} height={height} unit={unit} tilt={tilt} /> : null}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shadeA]} />
        </>
      ) : (
        <>
          <Image source={{ uri: cover }} style={[StyleSheet.absoluteFill, styles.blurred]} contentFit="cover" blurRadius={unit * 5} transition={0} />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dimB]} />
          {foil ? <FoilStack layers={paint.under} width={width} height={height} tilt={tilt} /> : null}
          {stage ? <Window uri={cover} ratio={ratio} bleed={layout === 'bleed'} stage={stage} unit={unit} /> : null}
        </>
      )}
      {foil ? <FoilStack layers={paint.art} width={width} height={height} tilt={tilt} /> : null}
      <Lettering item={item} facts={facts} gold={paint.gold} hue={style.hue} unit={unit} onStage={onStage} />
      {foil ? <Glare width={width} height={height} tilt={tilt} /> : null}
    </CardShell>
  );
});

const styles = StyleSheet.create({
  shadeA: {
    experimental_backgroundImage:
      'linear-gradient(180deg, rgba(4,4,10,0.52) 0%, rgba(4,4,10,0.18) 15%, rgba(4,4,10,0) 27%, rgba(4,4,10,0) 58%, rgba(4,4,10,0.36) 75%, rgba(4,4,10,0.74) 100%)',
  },
  blurred: { transform: [{ scale: 1.3 }], opacity: 0.72 },
  dimB: {
    experimental_backgroundImage:
      'linear-gradient(180deg, rgba(4,4,8,0.55) 0%, rgba(4,4,8,0.28) 22%, rgba(4,4,8,0.2) 50%, rgba(4,4,8,0.6) 76%, rgba(4,4,8,0.8) 100%)',
  },
  content: { ...StyleSheet.absoluteFill, flexDirection: 'column' },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  titleBox: { flex: 1, minWidth: 0 },
  title: { fontWeight: '900', letterSpacing: -0.3 },
  year: { fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center' },
  stage: { flex: 1, minHeight: 0 },
  bottom: {},
  genres: { flexDirection: 'row', flexWrap: 'wrap' },
  genre: { color: '#ffffff', fontWeight: '800', letterSpacing: 0.2, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 0.1 },
  consoles: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  consoleItem: { flexDirection: 'row', alignItems: 'center' },
  glyph: { textShadowColor: '#000000', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1.5 },
  console: { fontWeight: '800', letterSpacing: 1 },
  sep: { transform: [{ rotate: '45deg' }], experimental_backgroundImage: 'linear-gradient(135deg, #ffffff, #8e97aa)' },
  hidden: { opacity: 0 },
  coin: { borderRadius: 999, experimental_backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #c3c9d4 52%, #eef1f6 100%)' },
  coinGold: { experimental_backgroundImage: 'linear-gradient(180deg, #fff6d2 0%, #d8a943 55%, #fbe7a6 100%)' },
  coinLabel: { color: '#14151c', fontWeight: '900' },
  strip: { position: 'absolute', overflow: 'hidden' },
  bandLine: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', boxShadow: '0 0 0 1px rgba(0,0,0,0.28)' },
  window: { position: 'absolute' },
  reflectSlice: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  bleedLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.05), rgba(255,255,255,0.7) 50%, rgba(255,255,255,0.05))',
  },
});
