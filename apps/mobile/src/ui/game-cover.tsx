import { useEffect, useId, useState, type ReactNode } from 'react';
import { Platform, View, type FilterFunction, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import Svg, { ClipPath, Defs, FeColorMatrix, FeGaussianBlur, Filter, G, Image as SvgImage, Line, LinearGradient, Mask, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { editionCoverUrls, MAX_EDITIONS, MIN_EDITIONS, openGameLabel, packGeometry, parseLocalCover, shouldContain } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SKELETON_FADE_MS } from '@clube-do-jogo/domain';
import { useColor, useRadius } from '@/theme';
import { Press, Text } from './base';
import { radialCenterY, svgColor } from './paint';

export interface GameCoverEdition {
  title: string;
  cover: string;
}

interface Size {
  width: number;
  height: number;
}

const REFLECTIONS = [
  { above: true, strength: 0.32, reach: 70, blur: 2.5 },
  { above: false, strength: 0.42, reach: 95, blur: 5 },
  { above: false, strength: 0.6, reach: 40, blur: 0.6 },
] as const;
const FADE = [
  [0, 1],
  [0.22, 0.62],
  [0.5, 0.32],
  [0.78, 0.1],
  [1, 0],
] as const;
const SATURATE = 0.7;
const BRIGHTNESS = 0.85;
const BACKDROP_BLUR = 16;
const VIEW_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const sheen = 'linear-gradient(to bottom, rgba(255,255,255,0.08), rgba(255,255,255,0) 18%)';
const edges = 'inset 0 1px 0 rgba(255,255,255,0.4), inset 1px 0 0 rgba(255,255,255,0.1), inset -1px 0 0 rgba(0,0,0,0.28), inset 0 -1px 0 rgba(0,0,0,0.35)';
const scrim = 'linear-gradient(to top, rgba(0,0,0,0.3), rgba(0,0,0,0) 50%, rgba(255,255,255,0.05))';
const cleanId = (raw: string) => raw.replace(/[^a-zA-Z0-9]/g, '');
const MEASURED_LIMIT = 600;
const measured = new Map<string, number>();

function remember(uri: string, ratio: number) {
  if (!(ratio > 0)) return;
  measured.delete(uri);
  measured.set(uri, ratio);
  if (measured.size > MEASURED_LIMIT) measured.delete(measured.keys().next().value as string);
}

export function hueOf(title: string) {
  return [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
}

export function usePosterRadius() {
  return Math.max(0, useRadius('card') - 4);
}

function Arrive({ children }: { children: ReactNode }) {
  const opacity = useSharedValue(0);
  useEffect(() => {
    opacity.set(withTiming(1, { duration: SKELETON_FADE_MS }));
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View pointerEvents="none" className="absolute inset-0" style={style}>
      {children}
    </Animated.View>
  );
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

function Reflection({ id, uri, spec, top, size }: { id: string; uri: string; spec: (typeof REFLECTIONS)[number]; top: number; size: Size }) {
  const { width, height } = size;
  const edge = spec.above ? height : 0;
  const reach = ((spec.above ? -height : height) * spec.reach) / 100;
  const filter: FilterFunction[] | undefined = Platform.OS === 'android' ? [{ blur: spec.blur }, { saturate: SATURATE }, { brightness: BRIGHTNESS }] : undefined;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top, width, height, overflow: 'hidden', filter }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1={0} y1={edge} x2={0} y2={edge + reach}>
            {FADE.map(([offset, k]) => {
              const v = Math.round(255 * spec.strength * k);
              return <Stop key={offset} offset={offset} stopColor={`rgb(${v},${v},${v})`} />;
            })}
          </LinearGradient>
          <Mask id={`${id}m`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <Rect width={width} height={height} fill={`url(#${id}g)`} />
          </Mask>
          {filter ? null : (
            <Filter id={`${id}f`}>
              <FeGaussianBlur stdDeviation={spec.blur} />
              <FeColorMatrix type="saturate" values={String(SATURATE)} />
              <FeColorMatrix type="matrix" values={`${BRIGHTNESS} 0 0 0 0 0 ${BRIGHTNESS} 0 0 0 0 0 ${BRIGHTNESS} 0 0 0 0 0 1 0`} />
            </Filter>
          )}
        </Defs>
        <G mask={`url(#${id}m)`}>
          <G filter={filter ? undefined : `url(#${id}f)`}>
            <G transform={`translate(0 ${height}) scale(1 -1)`}>
              <SvgImage href={{ uri }} width={width} height={height} preserveAspectRatio="none" />
            </G>
          </G>
        </G>
      </Svg>
    </View>
  );
}

function backdropColors(base: string) {
  const { hex } = svgColor(base);
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const light = 0.3 * 0.06;
  const alpha = 0.7 + light;
  const rgb = (values: number[]) => `rgb(${values.map(Math.round).join(',')})`;
  return {
    center: rgb(channels.map((c) => (c * 0.7 + 255 * light) / alpha)),
    centerAlpha: alpha,
    rim: rgb(channels.map((c) => c * 0.55)),
  };
}

function Contained({ uri, label, size, ratio, onError }: { uri: string; label: string; size: Size; ratio: number; onError: () => void }) {
  const id = cleanId(useId());
  const colors = backdropColors(useColor('bg-3'));
  const { width, height } = size;
  if (!(width > 0 && height > 0)) return null;
  const art = { width, height: width / ratio };
  const top = (height - art.height) / 2;
  const bottom = top + art.height;
  const shadow = { x: -width * 0.04, width: width * 1.08, height: art.height * 0.22 };
  const [above, ...below] = REFLECTIONS;
  return (
    <>
      <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <RadialGradient id={`${id}b`} cx={width / 2} cy={radialCenterY(height / 2, height)} fx={width / 2} fy={radialCenterY(height / 2, height)} rx={width * 1.2} ry={height * 0.6} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor={colors.center} stopOpacity={colors.centerAlpha} />
            <Stop offset={1} stopColor={colors.rim} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${id}b)`} />
      </Svg>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: 0.2, transform: [{ scale: 1.35 }], filter: VIEW_BLUR ? [{ blur: BACKDROP_BLUR }] : undefined }}>
        <Image source={uri} blurRadius={VIEW_BLUR ? 0 : BACKDROP_BLUR} contentFit="cover" style={{ width: '100%', height: '100%' }} />
      </View>
      <Reflection id={`${id}a`} uri={uri} spec={above} top={top - art.height} size={art} />
      <View collapsable={false} accessibilityRole="image" accessibilityLabel={label} style={{ position: 'absolute', left: 0, top, ...art }}>
        <Image source={uri} recyclingKey={uri} contentFit="fill" onError={onError} style={{ width: '100%', height: '100%' }} />
      </View>
      {below.map((spec, index) => (
        <Reflection key={spec.blur} id={`${id}u${index}`} uri={uri} spec={spec} top={bottom + 2} size={art} />
      ))}
      <Svg width={shadow.width} height={shadow.height} style={{ position: 'absolute', left: shadow.x, top: bottom }}>
        <Defs>
          <RadialGradient id={`${id}n`} cx={shadow.width / 2} cy={0} fx={shadow.width / 2} fy={0} rx={shadow.width * 0.5} ry={shadow.height * 0.22} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor="black" stopOpacity={0.6} />
            <Stop offset={1} stopColor="black" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}w`} cx={shadow.width / 2} cy={0} fx={shadow.width / 2} fy={0} rx={shadow.width * 0.56} ry={shadow.height} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor="black" stopOpacity={0.32} />
            <Stop offset={1} stopColor="black" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={shadow.width} height={shadow.height} fill={`url(#${id}w)`} />
        <Rect width={shadow.width} height={shadow.height} fill={`url(#${id}n)`} />
      </Svg>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top, ...art, boxShadow: edges, experimental_backgroundImage: sheen }} />
    </>
  );
}

function CoverArt({ src, title, size, priority }: { src: string; title: string; size: Size; priority?: boolean }) {
  const cover = imageUrl(src);
  const hints = parseLocalCover(src);
  const [failed, setFailed] = useState<string | null>(null);
  const [late, setLate] = useState<{ uri: string; ratio: number } | null>(null);
  if (!cover || failed === cover) return <Unavailable title={title} />;
  const known = measured.get(cover) ?? (late?.uri === cover ? late.ratio : undefined);
  const label = `Capa de ${title}`;
  const fail = () => setFailed(cover);
  const contained = hints?.contain === true || (known !== undefined && shouldContain(known, 1));
  if (contained && known !== undefined) {
    const art = <Contained uri={cover} label={label} size={size} ratio={known} onError={fail} />;
    return late?.uri === cover ? <Arrive>{art}</Arrive> : art;
  }
  const image = (
    <Image
      source={cover}
      recyclingKey={cover}
      accessibilityLabel={label}
      contentFit={hints?.contain ? 'contain' : 'cover'}
      transition={known === undefined || late?.uri === cover ? 0 : 120}
      priority={priority ? 'high' : 'normal'}
      onLoad={(e) => {
        const ratio = e.source.width / e.source.height;
        remember(cover, ratio);
        if (known === undefined) setLate({ uri: cover, ratio });
      }}
      onError={fail}
      style={{ width: '100%', height: '100%', opacity: known === undefined ? 0 : 1 }}
    />
  );
  return late?.uri === cover && !hints?.contain ? <Arrive>{image}</Arrive> : image;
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
  const radius = forced ?? Math.max(0, card - 4);
  let content;
  if (pack.length >= MIN_EDITIONS && failedPack !== packKey)
    content = <Pack covers={pack} label={`Capas das edições de ${title}`} size={size} ratio={ratio} onFail={() => setFailedPack(packKey)} />;
  else if (!src) content = <Unavailable title={title} />;
  else content = <CoverArt src={src} title={title} size={size} priority={priority} />;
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

export function Poster({ src, title, thumb, width, ratio = 3 / 4, radius: forced, className = '', onPress, priority }: { src?: string | null; title: string; thumb?: boolean; width?: number; ratio?: number; radius?: number; className?: string; onPress?: () => void; priority?: boolean }) {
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
        <CoverArt src={cover} title={title} size={size} priority={priority} />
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
