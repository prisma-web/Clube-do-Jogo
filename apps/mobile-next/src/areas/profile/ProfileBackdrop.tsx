import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { imageUrl } from '@/platform/config';
import Svg, { ClipPath, Defs, FeColorMatrix, FeGaussianBlur, Filter, G, Image as SvgImage, LinearGradient, Mask, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  BACKDROP_BASE_SCALE,
  COVER_CURVE,
  DEFAULT_BACKDROP_INTENSITY,
  DEFAULT_FRAMING,
  backdropLeans,
  backdropToneColor,
  backdropToneTints,
  type BackdropFraming,
  type BackdropTone,
} from '@clube-do-jogo/domain';
import { REM, useColor, useDark } from '@/theme';
import { mixRgb, rgbText, toRgb, type Rgb } from './color';

export const PORTRAIT = 5.5 * REM;
export const CUT = 3 * REM;
const BLANK_SHADES = [0.5, 0.82, 0.62, 1, 0.55];
const LIFT: Rgb = [11 / 255, 28 / 255, 34 / 255];
const BLANK_BASE: Rgb = [18 / 255, 25 / 255, 28 / 255];
const LUMA = [0.2126, 0.7152, 0.0722];
const CONTRAST = 1.3;
const LEVEL = 0.9;

export interface BackdropPanel {
  id?: string;
  url: string;
  framing?: BackdropFraming;
}

type Size = { width: number; height: number };

function useSizes(urls: readonly string[]): (Size | null)[] | null {
  const key = urls.join('|');
  const [sizes, setSizes] = useState<{ key: string; sizes: (Size | null)[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void Promise.all(
      key.split('|').map((url) =>
        Image.loadAsync(url).then(
          (ref) => ({ width: ref.width, height: ref.height }),
          () => null,
        ),
      ),
    ).then((next) => {
      if (alive) setSizes({ key, sizes: next });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  if (!key) return [];
  return sizes?.key === key ? sizes.sizes : null;
}

function gradeMatrix(depth: number, tint: Rgb | null, intensity: number): string {
  const gain = CONTRAST * LEVEL * depth;
  const offset = 0.5 * (1 - CONTRAST);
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

function coverRect(box: Size, image: Size, framing: BackdropFraming) {
  const fit = Math.max(box.width / image.width, box.height / image.height);
  const width = image.width * fit;
  const height = image.height * fit;
  const originX = box.width * framing.x;
  const originY = box.height * framing.y;
  const x = (box.width - width) * framing.x;
  const y = (box.height - height) * framing.y;
  const zoom = BACKDROP_BASE_SCALE * Math.max(1, framing.zoom);
  return { x: originX + (x - originX) * zoom, y: originY + (y - originY) * zoom, width: width * zoom, height: height * zoom };
}

export function ProfileBackdrop({
  panels,
  seed,
  cuts,
  tone,
  intensity = DEFAULT_BACKDROP_INTENSITY,
  width,
  height,
}: {
  panels: readonly BackdropPanel[];
  seed: string;
  cuts?: readonly number[] | null;
  tone: BackdropTone;
  intensity?: number;
  width: number;
  height: number;
}) {
  const accent = useColor('accent');
  const bg = useColor('bg');
  const dark = useDark();
  const sizes = useSizes(panels.map((panel) => imageUrl(panel.url) ?? ''));
  const ready = sizes !== null;
  const color = toRgb(backdropToneColor(tone, accent));
  const tint = backdropToneTints(tone) && intensity > 0 ? color : null;
  const slots: ReadonlyArray<Partial<BackdropPanel>> = panels.length ? panels : BLANK_SHADES.map(() => ({}));
  const count = slots.length;
  const leans = backdropLeans(count, seed, cuts);
  const share = width / count;
  const at = (index: number, lean: number | undefined, top: boolean, extra = 0) =>
    lean === undefined ? (index === 0 ? 0 : width) : index * share + (top ? 1 : -1) * lean * CUT + extra;
  const outline = (index: number) => {
    const left = leans[index - 1];
    const right = leans[index];
    return [
      [left === undefined ? 0 : at(index, left, true), 0],
      [right === undefined ? width : at(index + 1, right, true, 1), 0],
      [right === undefined ? width : at(index + 1, right, false, 1), height],
      [left === undefined ? 0 : at(index, left, false), height],
    ];
  };
  const points = (shape: number[][], dx = 0) => shape.map(([x, y]) => `${(x + dx).toFixed(1)},${y.toFixed(1)}`).join(' ');
  const blank = (shade: number) => {
    const base = color ?? [0.5, 0.5, 0.5];
    return [rgbText(mixRgb(base, BLANK_BASE, (95 * shade) / 100)), rgbText(mixRgb(base, BLANK_BASE, (38 * shade) / 100))];
  };
  const matrix = gradeMatrix(tone.depth, tint, intensity / 100);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="pb-fade" x1={0} y1={height} x2={0} y2={height - PORTRAIT * COVER_CURVE.side} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor="#fff" stopOpacity={0} />
            <Stop offset={1} stopColor="#fff" stopOpacity={1} />
          </LinearGradient>
          <RadialGradient id="pb-hole" cx={width / 2} cy={height} fx={width / 2} fy={height} rx={PORTRAIT * COVER_CURVE.radiusX} ry={PORTRAIT * COVER_CURVE.radiusY} gradientUnits="userSpaceOnUse">
            <Stop offset={COVER_CURVE.clear} stopColor="#fff" stopOpacity={0} />
            <Stop offset={1} stopColor="#fff" stopOpacity={1} />
          </RadialGradient>
          <RadialGradient id="pb-panel-shade" cx="50%" cy="45%" rx="80%" ry="80%" fx="50%" fy="45%">
            <Stop offset={0.55} stopColor="#000" stopOpacity={0} />
            <Stop offset={1} stopColor="#000" stopOpacity={0.25} />
          </RadialGradient>
          <RadialGradient id="pb-shade" cx="50%" cy="40%" rx="50%" ry="50%" fx="50%" fy="40%">
            <Stop offset={0.6} stopColor="#000" stopOpacity={0} />
            <Stop offset={1} stopColor="#000" stopOpacity={dark ? 0.22 : 0.06} />
          </RadialGradient>
          <Mask id="pb-fade-mask" x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
            <Rect x={0} y={0} width={width} height={height} fill="url(#pb-fade)" />
          </Mask>
          <Mask id="pb-hole-mask" x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
            <Rect x={0} y={0} width={width} height={height} fill="url(#pb-hole)" />
          </Mask>
          <Filter id="pb-grade" x={0} y={0} width="100%" height="100%">
            <FeColorMatrix type="matrix" values={matrix} />
          </Filter>
          <Filter id="pb-cast" x="-20%" y="-5%" width="140%" height="110%">
            <FeGaussianBlur stdDeviation={4.5} />
          </Filter>
          {slots.map((_, index) => (
            <ClipPath key={index} id={`pb-clip-${index}`}>
              <Polygon points={points(outline(index))} />
            </ClipPath>
          ))}
          {panels.length
            ? null
            : slots.map((_, index) => {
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
            {slots.map(({ id, url, framing = DEFAULT_FRAMING }, index) => {
              const box = { width: share + 4 * CUT, height };
              const left = index * share - 2 * CUT;
              const size = url && sizes ? sizes[index] : null;
              const rect = size ? coverRect(box, size, framing) : null;
              return (
                <G key={id ?? `${index}-${url ?? ''}`}>
                  {index > 0 ? <Polygon points={points(outline(index), -5)} fill="#000" fillOpacity={0.6} filter="url(#pb-cast)" /> : null}
                  <G clipPath={`url(#pb-clip-${index})`}>
                    {url ? (
                      <>
                        <Rect x={0} y={0} width={width} height={height} fill={rgbText(LIFT)} />
                        {ready && rect ? (
                          <SvgImage href={imageUrl(url) ?? url} x={left + rect.x} y={rect.y} width={rect.width} height={rect.height} preserveAspectRatio="none" filter="url(#pb-grade)" />
                        ) : null}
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
    </View>
  );
}
