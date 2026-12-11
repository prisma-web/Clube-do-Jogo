import { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, FeColorMatrix, FeGaussianBlur, Filter, G, Image as SvgImage, LinearGradient, Mask, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  BACKDROP_GAPS_BLUR,
  BACKDROP_GAPS_DIM,
  BACKDROP_GRAIN,
  BACKDROP_WHOLE_SHADOW,
  COVER_CURVE,
  DEFAULT_BACKDROP_INTENSITY,
  DEFAULT_FRAMING,
  backdropBackRect,
  backdropCoverRect,
  backdropGrainUri,
  backdropLeans,
  backdropLeavesGaps,
  backdropLevel,
  backdropPanelOutline,
  backdropToneColor,
  backdropToneTints,
  backdropWholeRect,
  blurhashTone,
  type BackdropFraming,
  type BackdropRect,
  type BackdropTone,
  type CoverTone,
  type FrameSize,
} from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { REM, useColor, useDark } from '@/theme';
import { mixRgb, rgbText, toRgb, type Rgb } from './color';
import { bounded, FEW_MAX } from '@/ui/bounded';

export const PORTRAIT = 5.5 * REM;
export const CUT = 3 * REM;
const OVERHANG = 0.64;
const BLANK_SHADES = [0.5, 0.82, 0.62, 1, 0.55];
const LIFT: Rgb = [11 / 255, 28 / 255, 34 / 255];
const BLANK_BASE: Rgb = [18 / 255, 25 / 255, 28 / 255];
const LUMA = [0.2126, 0.7152, 0.0722];
const CONTRAST = 1.3;

export function useBackdropBand() {
  const { height } = useWindowDimensions();
  const band = Math.min(13 * REM, Math.max(9 * REM, height * 0.22));
  return { band, height: band + PORTRAIT * OVERHANG };
}

export interface BackdropPanel {
  id?: string;
  url: string;
  framing?: BackdropFraming;
}

export interface BackdropLive {
  framing: SharedValue<{ id: string; framing: BackdropFraming } | null>;
  leans: SharedValue<number[] | null>;
}

export interface CoverSample extends FrameSize {
  tone: CoverTone | null;
}

const samples = new Map<string, CoverSample>();
const pending = new Map<string, Promise<CoverSample | null>>();

async function readSample(url: string): Promise<CoverSample | null> {
  try {
    const ref = await Image.loadAsync(url);
    const size = { width: ref.width, height: ref.height };
    const hash = await Image.generateBlurhashAsync(ref, [4, 3]).catch(() => null);
    ref.release();
    const sample = { ...size, tone: blurhashTone(hash) };
    samples.set(url, sample);
    return sample;
  } catch {
    return null;
  }
}

export function useCoverSamples(urls: readonly string[]): (CoverSample | null | undefined)[] {
  const key = urls.join('\n');
  const [known, setKnown] = useState<Readonly<Record<string, CoverSample | null>>>(() => Object.fromEntries(urls.flatMap((url) => (samples.has(url) ? [[url, samples.get(url)!]] : []))));
  useEffect(() => {
    let alive = true;
    const remember = (url: string, sample: CoverSample | null) => {
      if (alive) setKnown((current) => (current[url] === sample ? current : { ...current, [url]: sample }));
    };
    for (const url of key ? key.split('\n') : []) {
      const cached = samples.get(url);
      if (cached) {
        remember(url, cached);
        continue;
      }
      let request = pending.get(url);
      if (!request) {
        request = readSample(url).finally(() => pending.delete(url));
        pending.set(url, request);
      }
      void request.then((sample) => remember(url, sample));
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return urls.map((url) => known[url]);
}

let grain: string | null = null;

function useGrain(): string | null {
  const [uri, setUri] = useState(grain);
  useEffect(() => {
    if (uri) return;
    const id = requestIdleCallback(() => {
      grain = backdropGrainUri();
      setUri(grain);
    });
    return () => cancelIdleCallback(id);
  }, [uri]);
  return uri;
}

function gradeMatrix(depth: number, level: number, tint: Rgb | null, intensity: number, dim = 1): string {
  const gain = CONTRAST * level * depth * dim;
  const offset = 0.5 * (1 - CONTRAST) * dim;
  const tintLuma = tint ? Math.max(0.04, LUMA[0] * tint[0] + LUMA[1] * tint[1] + LUMA[2] * tint[2]) : 1;
  const rows: number[] = [];
  for (let k = 0; k < 3; k++) {
    const factor = tint ? 1 - intensity + (intensity * tint[k]) / tintLuma : 1;
    const keep = 1 - LIFT[k];
    rows.push(factor * gain * LUMA[0] * keep, factor * gain * LUMA[1] * keep, factor * gain * LUMA[2] * keep, 0, factor * offset * keep + LIFT[k]);
  }
  rows.push(0, 0, 0, 1, 0);
  return rows.map((value) => value.toFixed(4)).join(' ');
}

function outlinePath(width: number, height: number, leans: readonly number[], index: number, dx: number): string {
  'worklet';
  const [a, b, c, d] = backdropPanelOutline({ width, height, cut: CUT, leans }, index);
  const edge = index < leans.length ? 1 : 0;
  const at = (x: number, y: number) => `${(x + dx).toFixed(1)},${y.toFixed(1)}`;
  return `M${at(a.x, a.y)}L${at(b.x + edge, b.y)}L${at(c.x + edge, c.y)}L${at(d.x, d.y)}Z`;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedImage = Animated.createAnimatedComponent(SvgImage);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

const rectProps = ({ x, y, width, height }: BackdropRect, left: number) => {
  'worklet';
  return { x: left + x, y, width, height };
};

interface PanelArt {
  id: string;
  href: string;
  index: number;
  left: number;
  box: FrameSize;
  image: FrameSize;
  framing: BackdropFraming;
}

function StaticArt({ href, index, left, box, image, framing }: PanelArt) {
  if (!backdropLeavesGaps(framing.zoom))
    return <SvgImage href={href} {...rectProps(backdropCoverRect(box, image, framing), left)} preserveAspectRatio="none" filter={`url(#pb-grade-${index})`} />;
  const whole = rectProps(backdropWholeRect(box, image, framing, CUT), left);
  return (
    <>
      <SvgImage href={href} {...rectProps(backdropBackRect(box, image), left)} preserveAspectRatio="none" filter={`url(#pb-back-${index})`} />
      <Rect {...whole} fill="#000" fillOpacity={BACKDROP_WHOLE_SHADOW.opacity} filter="url(#pb-whole-shadow)" />
      <SvgImage href={href} {...whole} preserveAspectRatio="none" filter={`url(#pb-grade-${index})`} />
    </>
  );
}

function LiveArt({ id, href, index, left, box, image, framing, live }: PanelArt & { live: BackdropLive }) {
  const current = () => {
    'worklet';
    const moving = live.framing.get();
    return moving && moving.id === id ? moving.framing : framing;
  };
  const cover = useAnimatedProps(() => {
    const now = current();
    return { ...rectProps(backdropCoverRect(box, image, now), left), opacity: backdropLeavesGaps(now.zoom) ? 0 : 1 };
  });
  const back = useAnimatedProps(() => ({ opacity: backdropLeavesGaps(current().zoom) ? 1 : 0 }));
  const placeWhole = () => {
    'worklet';
    const now = current();
    return { ...rectProps(backdropWholeRect(box, image, now, CUT), left), opacity: backdropLeavesGaps(now.zoom) ? 1 : 0 };
  };
  const shadow = useAnimatedProps(placeWhole);
  const whole = useAnimatedProps(placeWhole);
  return (
    <>
      <AnimatedImage href={href} {...rectProps(backdropBackRect(box, image), left)} preserveAspectRatio="none" filter={`url(#pb-back-${index})`} animatedProps={back} />
      <AnimatedRect fill="#000" fillOpacity={BACKDROP_WHOLE_SHADOW.opacity} filter="url(#pb-whole-shadow)" animatedProps={shadow} />
      <AnimatedImage href={href} preserveAspectRatio="none" filter={`url(#pb-grade-${index})`} animatedProps={whole} />
      <AnimatedImage href={href} preserveAspectRatio="none" filter={`url(#pb-grade-${index})`} animatedProps={cover} />
    </>
  );
}

function LiveOutline({ width, height, leans, index, dx, live, ...paint }: { width: number; height: number; leans: readonly number[]; index: number; dx: number; live: BackdropLive; fill?: string; fillOpacity?: number; filter?: string }) {
  const props = useAnimatedProps(() => ({ d: outlinePath(width, height, live.leans.get() ?? leans, index, dx) }));
  return <AnimatedPath {...paint} animatedProps={props} />;
}

function Outline({ live, ...props }: { width: number; height: number; leans: readonly number[]; index: number; dx: number; live?: BackdropLive; fill?: string; fillOpacity?: number; filter?: string }) {
  if (live) return <LiveOutline {...props} live={live} />;
  const { width, height, leans, index, dx, ...paint } = props;
  return <Path {...paint} d={outlinePath(width, height, leans, index, dx)} />;
}

function DissolveMasks({ width, height, prefix }: { width: number; height: number; prefix: string }) {
  return (
    <>
      <LinearGradient id={`${prefix}-fade`} x1={0} y1={height} x2={0} y2={height - PORTRAIT * COVER_CURVE.side} gradientUnits="userSpaceOnUse">
        <Stop offset={0} stopColor="#fff" stopOpacity={0} />
        <Stop offset={1} stopColor="#fff" stopOpacity={1} />
      </LinearGradient>
      <RadialGradient id={`${prefix}-hole`} cx={width / 2} cy="100%" fx={width / 2} fy="100%" rx={PORTRAIT * COVER_CURVE.radiusX} ry={PORTRAIT * COVER_CURVE.radiusY} gradientUnits="userSpaceOnUse">
        <Stop offset={COVER_CURVE.clear} stopColor="#fff" stopOpacity={0} />
        <Stop offset={1} stopColor="#fff" stopOpacity={1} />
      </RadialGradient>
      <Mask id={`${prefix}-fade-mask`} x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${prefix}-fade)`} />
      </Mask>
      <Mask id={`${prefix}-hole-mask`} x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${prefix}-hole)`} />
      </Mask>
    </>
  );
}

function Grain({ width, height }: { width: number; height: number }) {
  const uri = useGrain();
  if (!uri) return null;
  const { size, opacity } = BACKDROP_GRAIN;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, opacity, mixBlendMode: 'overlay' }}>
      <Svg width={width} height={height}>
        <Defs>
          <DissolveMasks width={width} height={height} prefix="pg" />
          <Pattern id="pg-tile" patternUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
            <SvgImage href={uri} x={0} y={0} width={size} height={size} preserveAspectRatio="none" />
          </Pattern>
        </Defs>
        <G mask="url(#pg-fade-mask)">
          <G mask="url(#pg-hole-mask)">
            <Rect x={0} y={0} width={width} height={height} fill="url(#pg-tile)" />
          </G>
        </G>
      </Svg>
    </View>
  );
}

export function ProfileBackdrop({
  panels,
  seed,
  cuts,
  tone,
  intensity = DEFAULT_BACKDROP_INTENSITY,
  width,
  height,
  live,
}: {
  panels: readonly BackdropPanel[];
  seed: string;
  cuts?: readonly number[] | null;
  tone: BackdropTone;
  intensity?: number;
  width: number;
  height: number;
  live?: BackdropLive;
}) {
  const accent = useColor('accent');
  const bg = useColor('bg');
  const dark = useDark();
  const hrefs = panels.map((panel) => imageUrl(panel.url) ?? panel.url);
  const found = useCoverSamples(hrefs);
  const color = toRgb(backdropToneColor(tone, accent));
  const tint = backdropToneTints(tone) && intensity > 0 ? color : null;
  const slots: ReadonlyArray<Partial<BackdropPanel>> = panels.length ? panels : BLANK_SHADES.map(() => ({}));
  const count = slots.length;
  const leans = backdropLeans(count, seed, cuts);
  const share = width / count;
  const box = { width: share + 4 * CUT, height };
  const blank = (shade: number) => {
    const base = color ?? [0.5, 0.5, 0.5];
    return [rgbText(mixRgb(base, BLANK_BASE, (95 * shade) / 100)), rgbText(mixRgb(base, BLANK_BASE, (38 * shade) / 100))];
  };
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width, height, isolation: 'isolate' }}>
      <Svg width={width} height={height}>
        <Defs>
          <DissolveMasks width={width} height={height} prefix="pb" />
          <RadialGradient id="pb-panel-shade" cx="50%" cy="45%" rx="80%" ry="80%" fx="50%" fy="45%">
            <Stop offset={0.55} stopColor="#000" stopOpacity={0} />
            <Stop offset={1} stopColor="#000" stopOpacity={0.25} />
          </RadialGradient>
          <RadialGradient id="pb-shade" cx="50%" cy="40%" rx="50%" ry="50%" fx="50%" fy="40%">
            <Stop offset={0.6} stopColor="#000" stopOpacity={0} />
            <Stop offset={1} stopColor="#000" stopOpacity={dark ? 0.22 : 0.06} />
          </RadialGradient>
          <Filter id="pb-cast" x="-20%" y="-5%" width="140%" height="110%">
            <FeGaussianBlur stdDeviation={4.5} />
          </Filter>
          <Filter id="pb-whole-shadow" filterUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <FeGaussianBlur stdDeviation={BACKDROP_WHOLE_SHADOW.blur / 2} />
          </Filter>
          {panels.map((_, index) => {
            const level = backdropLevel(found[index]?.tone);
            return [
              <Filter key={`grade-${index}`} id={`pb-grade-${index}`} x={0} y={0} width="100%" height="100%">
                <FeColorMatrix type="matrix" values={gradeMatrix(tone.depth, level, tint, intensity / 100)} />
              </Filter>,
              <Filter key={`back-${index}`} id={`pb-back-${index}`}>
                <FeGaussianBlur stdDeviation={BACKDROP_GAPS_BLUR} />
                <FeColorMatrix type="matrix" values={gradeMatrix(tone.depth, level, tint, intensity / 100, BACKDROP_GAPS_DIM)} />
              </Filter>,
            ];
          })}
          {bounded(slots, FEW_MAX).map((_, index) => (
            <ClipPath key={index} id={`pb-clip-${index}`}>
              <Outline width={width} height={height} leans={leans} index={index} dx={0} live={live} />
            </ClipPath>
          ))}
          {panels.length
            ? null
            : bounded(slots, FEW_MAX).map((_, index) => {
                const [from, to] = blank(BLANK_SHADES[index] ?? 1);
                return (
                  <LinearGradient key={index} id={`pb-blank-${index}`} x1="0.33" y1="0" x2="0.67" y2="1">
                    <Stop offset={0} stopColor={from} />
                    <Stop offset={0.85} stopColor={to} />
                  </LinearGradient>
                );
              })}
        </Defs>
        <G mask="url(#pb-fade-mask)">
          <G mask="url(#pb-hole-mask)">
            {bounded(slots, FEW_MAX).map(({ id, url, framing = DEFAULT_FRAMING }, index) => {
              const left = index * share - 2 * CUT;
              const sample = url ? found[index] : null;
              const art = sample ? { id: id ?? `${index}`, href: hrefs[index], index, left, box, image: sample, framing } : null;
              return (
                <G key={id ?? `${index}-${url ?? ''}`}>
                  {index > 0 ? <Outline width={width} height={height} leans={leans} index={index} dx={-5} live={live} fill="#000" fillOpacity={0.6} filter="url(#pb-cast)" /> : null}
                  <G clipPath={`url(#pb-clip-${index})`}>
                    {url ? (
                      <>
                        <Rect x={0} y={0} width={width} height={height} fill={rgbText(LIFT)} />
                        {art ? live ? <LiveArt {...art} live={live} /> : <StaticArt {...art} /> : null}
                      </>
                    ) : (
                      <Rect x={left} y={0} width={box.width} height={height} fill={`url(#pb-blank-${index})`} />
                    )}
                    <Rect x={left} y={0} width={box.width} height={height} fill="url(#pb-panel-shade)" />
                  </G>
                </G>
              );
            })}
            <Rect x={0} y={0} width={width} height={height} fill={bg} fillOpacity={0.1} />
            {dark ? null : <Rect x={0} y={0} width={width} height={height} fill="#fff" fillOpacity={0.2} />}
            <Rect x={0} y={0} width={width} height={height} fill="url(#pb-shade)" />
          </G>
        </G>
      </Svg>
      <Grain width={width} height={height} />
    </View>
  );
}
