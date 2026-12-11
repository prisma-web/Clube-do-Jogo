import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Image, type ImageRef } from 'expo-image';
import Svg, { Defs, LinearGradient, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { gameCardFacts, quickCardFoilRecipe, quickCardGenreHue, quickCardStyle, quickCardTitle, type GameCardFacts, type QuickCardLayout, type QuickCardTitleSize, type RankingItem } from '@clube-do-jogo/domain';
import { Icon, Text } from '@/ui/base';
import { CardGlass, CardShell, Lettered } from './CardSurface';
import { CARD_RATIO } from './geometry';
import { enamel, genreHsl } from './paint';
import { bounded, FEW_MAX } from '@/ui/bounded';

const TITLE_SIZE: Record<QuickCardTitleSize, number> = { s: 8.2, m: 7, l: 6, xl: 5.1 };
const HEX = '15,0 85,0 100,50 85,100 15,100 0,50';
const HEX_INNER = '15.6,3 84.4,3 98,50 84.4,97 15.6,97 2,50';
const REFLECTION_SLICES = 6;

export function cardAccessibilityLabel(item: RankingItem): string {
  const facts = gameCardFacts(item.game);
  const platforms = facts.platforms.join(', ') + (facts.morePlatforms ? ` e mais ${facts.morePlatforms}` : '');
  return [item.game.title, facts.year, facts.genres.join(', '), platforms, facts.hours ? `${Math.max(1, Math.round(facts.hours))} h` : null].filter(Boolean).join('. ');
}

function YearGem({ year, hue, gold, unit }: { year: number; hue: number; gold: boolean; unit: number }) {
  const paint = enamel(hue, gold);
  const rim = gold ? ['#fff6cf', '#c9962e', '#ffefb0', '#8a5f17', '#e8c164'] : ['#fdfdff', '#a7adba', '#f2f4f9', '#767d8b', '#dadee7'];
  return (
    <View style={{ minWidth: unit * 20.5, height: unit * 10, marginTop: unit * 0.3, paddingHorizontal: unit * 3.6, alignItems: 'center', justifyContent: 'center', boxShadow: `0 ${unit * 0.9}px ${unit * 1.1}px rgba(0,0,0,0.35)` }}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="rim" x1="0.33" y1="0" x2="0.67" y2="1">
            {bounded(rim, FEW_MAX).map((color, i) => (
              <Stop key={i} offset={[0, 0.28, 0.5, 0.76, 1][i]} stopColor={color} />
            ))}
          </LinearGradient>
          <RadialGradient id="enamel" cx="50" cy="0" rx="60" ry="95" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={paint.hi} />
            <Stop offset="0.72" stopColor={paint.lo} />
            <Stop offset="1" stopColor={paint.lo} />
          </RadialGradient>
          <LinearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.3} />
            <Stop offset="0.4" stopColor="#ffffff" stopOpacity={0.08} />
            <Stop offset="0.52" stopColor="#ffffff" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Polygon points={HEX} fill="url(#rim)" />
        <Polygon points={HEX_INNER} fill="url(#enamel)" />
        <Polygon points={HEX_INNER} fill="url(#shine)" />
      </Svg>
      <Lettered size={unit * 5.5} leading={1} align="center" style={styles.year}>
        {String(year)}
      </Lettered>
    </View>
  );
}

function GenreTag({ genre, unit }: { genre: string; unit: number }) {
  const hue = quickCardGenreHue(genre);
  return (
    <View
      style={{
        maxWidth: '100%',
        transform: [{ skewX: '-12deg' }],
        borderRadius: unit * 0.9,
        paddingTop: unit * 1.25,
        paddingBottom: unit * 1.35,
        paddingHorizontal: unit * 2.8,
        experimental_backgroundImage: `linear-gradient(100deg, rgba(255,255,255,0) 22%, rgba(255,255,255,0.26) 36%, rgba(255,255,255,0) 50%), linear-gradient(180deg, ${genreHsl(hue, 74, 54)} 0%, ${genreHsl(hue, 70, 40)} 52%, ${genreHsl(hue, 76, 27)} 100%)`,
        boxShadow: `inset 0 1px 0 ${genreHsl(hue, 100, 84, 0.9)}, inset 0 -1px 0 rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.6), 0 ${unit * 0.9}px ${unit * 1.8}px -${unit * 0.3}px rgba(0,0,0,0.65)`,
      }}
    >
      <Text numberOfLines={1} maxFontSizeMultiplier={1} style={[styles.genre, { fontSize: unit * 3.4, lineHeight: unit * 3.4, transform: [{ skewX: '12deg' }], textShadowOffset: { width: 0, height: unit * 0.3 } }]}>
        {genre}
      </Text>
    </View>
  );
}

function ConsoleLine({ facts, gold, unit }: { facts: GameCardFacts; gold: boolean; unit: number }) {
  const [rows, setRows] = useState<Readonly<Record<number, number>>>({});
  const place = (index: number) => (event: LayoutChangeEvent) => {
    const y = Math.round(event.nativeEvent.layout.y);
    setRows((current) => (current[index] === y ? current : { ...current, [index]: y }));
  };
  return (
    <View style={[styles.consoles, { rowGap: unit, columnGap: unit * 1.9 }]}>
      <View style={styles.glyph}>
        <Icon name="gamepad-2" size={unit * 4.6} color="#ffffff" strokeWidth={2.2} />
      </View>
      {bounded(facts.platforms, FEW_MAX).map((platform, index) => (
        <View key={platform} style={styles.consoleItem} onLayout={place(index)}>
          {index > 0 ? (
            <View style={[styles.sep, { width: unit * 1.1, height: unit * 1.1, marginRight: unit * 1.9, boxShadow: `0 0 0 ${unit * 0.32}px rgba(0,0,0,0.6)` }, rows[index] !== undefined && rows[index] !== rows[index - 1] ? styles.hidden : null]} />
          ) : null}
          <Lettered size={unit * 3.3} numberOfLines={1} style={styles.console}>
            {platform.toUpperCase()}
          </Lettered>
        </View>
      ))}
      {facts.morePlatforms ? (
        <View style={[styles.coin, gold ? styles.coinGold : null, { paddingTop: unit * 0.7, paddingBottom: unit * 0.8, paddingHorizontal: unit * 1.7, boxShadow: `0 0 0 1px rgba(0,0,0,0.6), inset 0 -1px 0 rgba(0,0,0,0.25), 0 ${unit * 0.6}px ${unit * 1.2}px rgba(0,0,0,0.5)` }]}>
          <Text maxFontSizeMultiplier={1} style={[styles.coinLabel, { fontSize: unit * 3.1, lineHeight: unit * 3.1 }]}>
            +{facts.morePlatforms}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Lettering({ item, facts, gold, hue, unit, onStage }: { item: RankingItem; facts: GameCardFacts; gold: boolean; hue: number; unit: number; onStage?: (event: LayoutChangeEvent) => void }) {
  const title = quickCardTitle(item.game.title);
  const hours = facts.hours ? Math.max(1, Math.round(facts.hours)) : null;
  return (
    <View style={styles.content} pointerEvents="none">
      <View style={[styles.top, { gap: unit * 3.2, paddingTop: unit * 4.4, paddingRight: unit * 4.2, paddingLeft: unit * 5 }]}>
        <View style={styles.titleBox}>
          <Lettered size={unit * TITLE_SIZE[title.size]} leading={title.size === 'xl' ? 1.07 : 1.04} outline={0} color={gold ? '#fff1c4' : '#ffffff'} style={styles.title}>
            {title.text}
          </Lettered>
        </View>
        {facts.year !== null ? <YearGem year={facts.year} hue={hue} gold={gold} unit={unit} /> : null}
      </View>
      <View style={styles.stage} onLayout={onStage} />
      <View style={{ gap: unit * 2.6, paddingRight: unit * 4.2, paddingBottom: unit * 5, paddingLeft: unit * 5 }}>
        {facts.genres.length ? (
          <View style={[styles.genres, { rowGap: unit * 1.8, columnGap: unit * 2.4, paddingLeft: unit * 0.8 }]}>
            {bounded(facts.genres, FEW_MAX).map((genre) => (
              <GenreTag key={genre} genre={genre} unit={unit} />
            ))}
          </View>
        ) : null}
        {facts.platforms.length ? <ConsoleLine facts={facts} gold={gold} unit={unit} /> : null}
        {hours ? (
          <Lettered size={unit * 3.3} style={styles.console}>
            {`${hours} h`}
          </Lettered>
        ) : null}
      </View>
    </View>
  );
}

function Window({ cover, ratio, bleed, stage, unit, onDisplay }: { cover: ImageRef; ratio: number; bleed: boolean; stage: { y: number; width: number; height: number }; unit: number; onDisplay: () => void }) {
  const room = stage.height * 0.95;
  const width = Math.min(stage.width, room * 0.84 * ratio);
  const height = width / ratio;
  const left = (stage.width - width) / 2;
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
            <Image source={cover} style={{ position: 'absolute', left: 0, width, height, top: -index * slice, transform: [{ scaleY: -1 }] }} contentFit="cover" transition={0} onDisplay={onDisplay} />
          </View>
        );
      })}
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: bleed ? `0 ${unit * 2.5}px ${unit * 6}px -${unit * 2}px rgba(0,0,0,0.8)` : `0 0 0 1px rgba(255,255,255,0.28), 0 ${unit * 2.5}px ${unit * 6}px -${unit * 1.5}px rgba(0,0,0,0.85)` }]} />
      <Image source={cover} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} contentFit="cover" transition={0} onDisplay={onDisplay} />
      {bleed ? (
        <>
          <View style={[styles.bleedLine, { top: 0 }]} />
          <View style={[styles.bleedLine, { bottom: 0 }]} />
        </>
      ) : null}
    </View>
  );
}

function useDrawn(expected: number, onDrawn: () => void) {
  const [count, setCount] = useState(0);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || count < expected + 1) return;
    done.current = true;
    onDrawn();
  }, [count, expected, onDrawn]);
  return () => setCount((value) => value + 1);
}

export const CardBase = memo(function CardBase({ item, cover, layout, width, onDrawn }: {
  item: RankingItem;
  cover: ImageRef | null;
  layout: QuickCardLayout;
  width: number;
  onDrawn: () => void;
}) {
  const height = width * CARD_RATIO;
  const unit = width / 100;
  const style = quickCardStyle(item.game.id);
  const mark = useDrawn(cover ? 1 : 0, onDrawn);
  return (
    <View onLayout={mark}>
      <CardShell width={width} height={height} edge={null} rim={false}>
        {!cover ? (
          <>
            <View style={[StyleSheet.absoluteFill, styles.blank, { experimental_backgroundImage: `radial-gradient(circle at 30% 20%, ${genreHsl(style.hue, 70, 45, 0.75)}, rgba(0,0,0,0) 70%), linear-gradient(165deg, ${genreHsl(style.hue, 40, 22)}, ${genreHsl(style.hue, 45, 8)})` }]}>
              <Text maxFontSizeMultiplier={1} style={{ color: 'rgba(255,255,255,0.22)', fontSize: unit * 40, lineHeight: unit * 44, fontWeight: '900' }}>
                {item.game.title.trim().charAt(0).toUpperCase()}
              </Text>
            </View>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade]} />
          </>
        ) : layout === 'full' ? (
          <>
            <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ left: '50%', top: '40%' }} transition={0} onDisplay={mark} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade]} />
          </>
        ) : (
          <>
            <Image source={cover} style={[StyleSheet.absoluteFill, styles.backdrop]} contentFit="cover" blurRadius={unit * 5} transition={0} onDisplay={mark} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim]} />
          </>
        )}
      </CardShell>
    </View>
  );
});

export const CardOver = memo(function CardOver({ item, cover, layout, ratio, width, onDrawn }: {
  item: RankingItem;
  cover: ImageRef | null;
  layout: QuickCardLayout;
  ratio: number | null;
  width: number;
  onDrawn: () => void;
}) {
  const height = width * CARD_RATIO;
  const unit = width / 100;
  const style = quickCardStyle(item.game.id);
  const gold = quickCardFoilRecipe(style.foil, style.seed).gold;
  const facts = gameCardFacts(item.game);
  const [stage, setStage] = useState<{ y: number; width: number; height: number } | null>(null);
  const framed = layout !== 'full' && !!cover && !!ratio;
  const mark = useDrawn(framed ? REFLECTION_SLICES + 2 : 0, onDrawn);
  const onStage = framed
    ? (event: LayoutChangeEvent) => {
        const next = event.nativeEvent.layout;
        setStage((current) => (current && current.y === next.y && current.height === next.height && current.width === next.width ? current : { y: next.y, width: next.width, height: next.height }));
        mark();
      }
    : undefined;
  return (
    <View onLayout={mark}>
      <CardGlass width={width} height={height}>
        {framed && stage ? <Window cover={cover} ratio={ratio} bleed={layout === 'bleed'} stage={stage} unit={unit} onDisplay={mark} /> : null}
        <Lettering item={item} facts={facts} gold={gold} hue={style.hue} unit={unit} onStage={onStage} />
      </CardGlass>
    </View>
  );
});

const styles = StyleSheet.create({
  shade: { experimental_backgroundImage: 'linear-gradient(180deg, rgba(4,4,10,0.52) 0%, rgba(4,4,10,0.18) 15%, rgba(4,4,10,0) 27%, rgba(4,4,10,0) 58%, rgba(4,4,10,0.36) 75%, rgba(4,4,10,0.74) 100%)' },
  blank: { alignItems: 'center', justifyContent: 'center' },
  backdrop: { transform: [{ scale: 1.3 }], filter: [{ saturate: 1.5 }, { brightness: 0.72 }] },
  dim: { experimental_backgroundImage: 'linear-gradient(180deg, rgba(4,4,8,0.55) 0%, rgba(4,4,8,0.28) 22%, rgba(4,4,8,0.2) 50%, rgba(4,4,8,0.6) 76%, rgba(4,4,8,0.8) 100%)' },
  content: { ...StyleSheet.absoluteFill, flexDirection: 'column' },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  titleBox: { flex: 1, minWidth: 0 },
  title: { fontWeight: '900', letterSpacing: -0.4 },
  year: { fontWeight: '900', fontVariant: ['tabular-nums'] },
  stage: { flex: 1, minHeight: 0 },
  genres: { flexDirection: 'row', flexWrap: 'wrap' },
  genre: { color: '#ffffff', fontWeight: '800', letterSpacing: 0.2, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 0.1 },
  consoles: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  consoleItem: { flexDirection: 'row', alignItems: 'center' },
  glyph: { filter: [{ dropShadow: { offsetX: 0, offsetY: 1, standardDeviation: 1, color: '#000000' } }] },
  console: { fontWeight: '800', letterSpacing: 1 },
  sep: { transform: [{ rotate: '45deg' }], experimental_backgroundImage: 'linear-gradient(135deg, #ffffff, #8e97aa)' },
  hidden: { opacity: 0 },
  coin: { borderRadius: 999, experimental_backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #c3c9d4 52%, #eef1f6 100%)' },
  coinGold: { experimental_backgroundImage: 'linear-gradient(180deg, #fff6d2 0%, #d8a943 55%, #fbe7a6 100%)' },
  coinLabel: { color: '#14151c', fontWeight: '900' },
  window: { position: 'absolute' },
  reflectSlice: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  bleedLine: { position: 'absolute', left: 0, right: 0, height: 1, zIndex: 2, experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.05), rgba(255,255,255,0.7) 50%, rgba(255,255,255,0.05))' },
});
