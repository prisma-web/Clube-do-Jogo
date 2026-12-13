import { useCallback, useEffect, useId, useLayoutEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import Svg, { ClipPath, Defs, G, Image as SvgImage, Line, Polygon } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { catalogVariantUrl, coverAspect, coverFit, coverTier, editionCoverUrls, MAX_EDITIONS, MIN_EDITIONS, openGameLabel, packGeometry, parseLocalCover, SKELETON_FADE_MS, tierVariantWidth, type CoverTier } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { useColor, useRadius } from '@/theme';
import { Press, Text } from './base';
import { svgColor } from './paint';

export interface GameCoverEdition {
  title: string;
  cover: string;
}

interface Size {
  width: number;
  height: number;
}

const sheen = 'linear-gradient(to bottom, rgba(255,255,255,0.1), rgba(255,255,255,0) 30%)';
const floor = 'linear-gradient(to bottom, rgba(0,0,0,0.5), rgba(0,0,0,0) 14%), linear-gradient(to bottom, rgba(255,255,255,0.09), rgba(255,255,255,0) 70%)';
const scrim = 'linear-gradient(to top, rgba(0,0,0,0.3), rgba(0,0,0,0) 50%, rgba(255,255,255,0.05))';
const edges = {
  borderTopWidth: StyleSheet.hairlineWidth,
  borderLeftWidth: StyleSheet.hairlineWidth,
  borderRightWidth: StyleSheet.hairlineWidth,
  borderBottomWidth: StyleSheet.hairlineWidth,
  borderTopColor: 'rgba(255,255,255,0.4)',
  borderLeftColor: 'rgba(255,255,255,0.1)',
  borderRightColor: 'rgba(0,0,0,0.28)',
  borderBottomColor: 'rgba(0,0,0,0.35)',
} as const;
const HERO_BLUR = 16;
const VARIANTS_ON = process.env.EXPO_PUBLIC_CATALOG_VARIANTS === '1';
const cleanId = (raw: string) => raw.replace(/[^a-zA-Z0-9]/g, '');
const MEASURED_LIMIT = 600;
const measured = new Map<string, number>();
const plates = new Map<string, string>();

function remember(uri: string, aspect: number) {
  if (!(aspect > 0)) return;
  measured.delete(uri);
  measured.set(uri, aspect);
  if (measured.size > MEASURED_LIMIT) measured.delete(measured.keys().next().value as string);
}

function glassPlate(base: string) {
  const cached = plates.get(base);
  if (cached) return cached;
  const { hex } = svgColor(base);
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const rgb = (values: number[]) => `rgb(${values.map(Math.round).join(',')})`;
  const rim = rgb(channels.map((c) => c * 0.55));
  const center = rgb(channels.map((c) => c * 0.94 + 255 * 0.06));
  const plate = `linear-gradient(to bottom, ${rim}, ${center} 50%, ${rim})`;
  plates.set(base, plate);
  return plate;
}

export function hueOf(title: string) {
  return [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
}

export function usePosterRadius() {
  return Math.max(0, useRadius('card') - 4);
}

function Unavailable({ title }: { title: string }) {
  const hue = hueOf(title);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Capa de ${title} indisponível`}
      className="absolute inset-0 items-center justify-center gap-3 overflow-hidden p-3"
      style={{ experimental_backgroundImage: `linear-gradient(155deg, hsl(${hue}, 30%, 23%), hsl(${hue}, 15%, 8%))` }}
    >
      <Text className="absolute -right-4 -top-5 font-black" style={{ fontSize: 90, lineHeight: 100, color: 'rgba(255,255,255,0.05)' }}>
        {title.charAt(0)}
      </Text>
      <Text className="text-center text-sm font-semibold" style={{ color: 'rgba(255,255,255,0.9)' }}>
        {title}
      </Text>
      <Text style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)' }}>Capa indisponível</Text>
    </View>
  );
}

function Pack({ covers, label, size, ratio, onFail }: { covers: readonly string[]; label: string; size: Size; ratio: number; onFail: () => void }) {
  const id = cleanId(useId());
  const { slices, separators } = packGeometry(covers.length);
  const { width, height } = size;
  const key = covers.join('|');
  useEffect(() => {
    let live = true;
    void Image.prefetch(key.split('|')).then((ok) => {
      if (live && !ok) onFail();
    });
    return () => {
      live = false;
    };
  }, [key, onFail]);
  return (
    <View accessibilityRole="image" accessibilityLabel={label} className="absolute inset-0 bg-bg-3">
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            {slices.map((slice, index) => (
              <ClipPath key={slice.polygon} id={`${id}${index}`}>
                <Polygon points={slice.points.map(([x, y]) => `${(x / 100) * width},${(y / 100) * height}`).join(' ')} />
              </ClipPath>
            ))}
          </Defs>
          {slices.map((slice, index) => {
            const box = Math.max((slice.minWidth / 100) * width, height * ratio);
            return (
              <G key={covers[index]} clipPath={`url(#${id}${index})`}>
                <SvgImage href={{ uri: covers[index] }} x={(slice.center / 100) * width - box / 2} y={0} width={box} height={height} preserveAspectRatio="xMidYMid slice" />
              </G>
            );
          })}
          {separators.map((line) => {
            const top = ((line.top + 0.9) / 100) * width;
            const bottom = ((line.bottom + 0.9) / 100) * width;
            return (
              <G key={line.top}>
                <Line x1={top} y1={0} x2={bottom} y2={height} stroke="black" strokeOpacity={0.4} strokeWidth={5} />
                <Line x1={(line.top / 100) * width} y1={0} x2={(line.bottom / 100) * width} y2={height} stroke="white" strokeOpacity={0.85} strokeWidth={1.25} />
              </G>
            );
          })}
        </Svg>
      ) : null}
      <View pointerEvents="none" className="absolute inset-0" style={{ experimental_backgroundImage: scrim }} />
    </View>
  );
}

function CoverArt({ src, title, size, ratio, tier, priority }: { src: string; title: string; size: Size; ratio: number; tier: CoverTier; priority?: boolean }) {
  const cover = imageUrl(src);
  const plate = glassPlate(useColor('bg-3'));
  const [failed, setFailed] = useState<string | null>(null);
  const [variantFailed, setVariantFailed] = useState<string | null>(null);
  const [late, setLate] = useState<{ uri: string; aspect: number } | null>(null);
  const variantWidth = VARIANTS_ON && variantFailed !== cover ? tierVariantWidth(tier) : null;
  const source = cover && variantWidth ? catalogVariantUrl(cover, variantWidth) : cover;
  const known = cover ? (coverAspect(cover) ?? measured.get(cover) ?? null) : null;
  const opacity = useSharedValue(known === null ? 0 : 1);
  const shown = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  useLayoutEffect(() => {
    opacity.set(cover && (coverAspect(cover) ?? measured.get(cover)) ? 1 : 0);
  }, [cover, opacity]);
  useLayoutEffect(() => {
    if (late && late.uri === cover) opacity.set(withTiming(1, { duration: SKELETON_FADE_MS }));
  }, [late, cover, opacity]);
  if (!cover || failed === cover) return <Unavailable title={title} />;
  const aspect = known ?? (late?.uri === cover ? late.aspect : null);
  const contain = coverFit(aspect, ratio) === 'contain';
  const { width, height } = size;
  const art = contain && aspect && tier !== 'thumb' && width > 0 && height > 0 ? Math.min(height, width / aspect) : 0;
  const top = (height - art) / 2;
  return (
    <>
      {contain ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { experimental_backgroundImage: plate }]} /> : null}
      {contain && tier === 'hero' ? (
        <Image source={cover} accessible={false} blurRadius={HERO_BLUR} contentFit="cover" cachePolicy="memory-disk" style={[StyleSheet.absoluteFill, { opacity: 0.22, transform: [{ scale: 1.35 }] }]} />
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shown]}>
        <Image
          source={source}
          recyclingKey={source}
          cachePolicy="memory-disk"
          accessibilityLabel={`Capa de ${title}`}
          contentFit={contain ? 'contain' : 'cover'}
          transition={known !== null && tier === 'hero' ? 120 : 0}
          priority={priority ? 'high' : 'normal'}
          onLoad={(e) => {
            if (known !== null) return;
            const next = e.source.width / e.source.height;
            remember(cover, next);
            setLate({ uri: cover, aspect: next });
          }}
          onError={() => {
            if (source !== cover) setVariantFailed(cover);
            else setFailed(cover);
          }}
          style={{ width: '100%', height: '100%' }}
        />
      </Animated.View>
      {art > 0 ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: top + art, bottom: 0, experimental_backgroundImage: floor }} /> : null}
      {art > 0 ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top, height: art, experimental_backgroundImage: sheen, ...edges }} /> : null}
    </>
  );
}

function useFrameSize(width: number | undefined, ratio: number) {
  const [size, setSize] = useState<Size>({ width: width ?? 0, height: width ? width / ratio : 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w !== size.width || h !== size.height) setSize({ width: w, height: h });
  };
  return { size, onLayout };
}

export function GameCover({
  src,
  title,
  editions,
  width,
  ratio = 3 / 4,
  radius: forced,
  className = '',
  onPress,
  priority,
  hero,
}: {
  src?: string | null;
  title: string;
  editions?: readonly GameCoverEdition[] | null;
  width?: number;
  ratio?: number;
  radius?: number;
  className?: string;
  onPress?: () => void;
  priority?: boolean;
  hero?: boolean;
}) {
  const card = useRadius('card');
  const [failedPack, setFailedPack] = useState<string | null>(null);
  const { size, onLayout } = useFrameSize(width, ratio);
  const hints = parseLocalCover(src);
  const listed = (editions ?? [])
    .filter((edition) => edition?.cover && edition?.title)
    .slice(0, MAX_EDITIONS)
    .map((edition) => imageUrl(edition.cover))
    .filter((url): url is string => !!url);
  const hinted = hints?.editions ? editionCoverUrls(hints).map((url) => imageUrl(url)).filter((url): url is string => !!url) : [];
  const pack = listed.length >= MIN_EDITIONS ? listed : hinted;
  const packKey = pack.join('|');
  const failPack = useCallback(() => setFailedPack(packKey), [packKey]);
  const radius = forced ?? Math.max(0, card - 4);
  let content;
  if (pack.length >= MIN_EDITIONS && failedPack !== packKey)
    content = <Pack covers={pack} label={`Capas das edições de ${title}`} size={size} ratio={ratio} onFail={failPack} />;
  else if (!src) content = <Unavailable title={title} />;
  else content = <CoverArt src={src} title={title} size={size} ratio={ratio} tier={coverTier(width ?? size.width, hero)} priority={priority || hero} />;
  const frame = (
    <View onLayout={onLayout} collapsable={false} className={`shrink-0 overflow-hidden border-hairline border-separator bg-fill-3 ${className}`} style={{ borderRadius: radius, width, aspectRatio: ratio }}>
      {content}
    </View>
  );
  if (!onPress) return frame;
  return (
    <Press label={openGameLabel(title)} onPress={onPress} feedback="scale">
      {frame}
    </Press>
  );
}

export function Poster({ src, title, thumb, width, ratio = 3 / 4, radius: forced, className = '', onPress, priority, hero }: { src?: string | null; title: string; thumb?: boolean; width?: number; ratio?: number; radius?: number; className?: string; onPress?: () => void; priority?: boolean; hero?: boolean }) {
  const standard = usePosterRadius();
  const { size, onLayout } = useFrameSize(width, ratio);
  const cover = src?.trim() ? src : null;
  const radius = forced ?? (thumb ? 8 : standard);
  const frame = (
    <View
      onLayout={onLayout}
      collapsable={false}
      accessibilityRole={cover ? undefined : 'image'}
      accessibilityLabel={cover ? undefined : `Capa de ${title} indisponível`}
      className={`shrink-0 items-center justify-center overflow-hidden border-hairline border-separator bg-fill-3 ${className}`}
      style={{ borderRadius: radius, width, aspectRatio: ratio }}
    >
      {cover ? (
        <CoverArt src={cover} title={title} size={size} ratio={ratio} tier={thumb && !hero ? 'thumb' : coverTier(width ?? size.width, hero)} priority={priority || hero} />
      ) : thumb ? (
        <Text className="text-headline text-label-3">{title.trim().charAt(0).toUpperCase()}</Text>
      ) : (
        <Text numberOfLines={4} className="px-3 text-center text-subhead font-medium text-label-2">
          {title}
        </Text>
      )}
    </View>
  );
  if (!onPress) return frame;
  return (
    <Press label={openGameLabel(title)} onPress={onPress} feedback="scale">
      {frame}
    </Press>
  );
}
