import { useEffect, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { BlendMode, Canvas, ClipOp, FilterMode, MipmapMode, Picture, Skia, TileMode, type SkCanvas, type SkImage, type SkPaint, type SkPath, type SkShader } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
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

const SKIA_IMAGES_MAX = 24;
const skiaImages = new Map<string, SkImage>();
const skiaLoading = new Map<string, Promise<SkImage | null>>();

function loadSkiaImage(url: string): Promise<SkImage | null> {
  const cached = skiaImages.get(url);
  if (cached) return Promise.resolve(cached);
  let request = skiaLoading.get(url);
  if (!request) {
    request = Skia.Data.fromURI(url)
      .then((data) => {
        const image = Skia.Image.MakeImageFromEncoded(data);
        if (!image) return null;
        skiaImages.set(url, image);
        const oldest = skiaImages.size > SKIA_IMAGES_MAX ? skiaImages.keys().next().value : undefined;
        if (oldest !== undefined) skiaImages.delete(oldest);
        return image;
      })
      .catch(() => null)
      .finally(() => skiaLoading.delete(url));
    skiaLoading.set(url, request);
  }
  return request;
}

function useSkiaImages(urls: readonly string[]): (SkImage | null)[] {
  const key = urls.join('\n');
  const [held, setHeld] = useState<ReadonlyMap<string, SkImage>>(() => new Map());
  useEffect(() => {
    let alive = true;
    for (const url of key ? key.split('\n') : []) {
      void loadSkiaImage(url).then((image) => {
        if (alive && image) setHeld((prev) => (prev.get(url) === image ? prev : new Map(prev).set(url, image)));
      });
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return urls.map((url) => held.get(url) ?? skiaImages.get(url) ?? null);
}

let grain: SkImage | null = null;

function useGrain(): SkImage | null {
  const [image, setImage] = useState(grain);
  useEffect(() => {
    if (image) return;
    const id = requestIdleCallback(() => {
      const uri = backdropGrainUri();
      grain = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(uri.slice(uri.indexOf(',') + 1)));
      setImage(grain);
    });
    return () => cancelIdleCallback(id);
  }, [image]);
  return image;
}

function gradeMatrix(depth: number, level: number, tint: Rgb | null, intensity: number, dim = 1): number[] {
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
  return rows;
}

function outlinePath(width: number, height: number, leans: readonly number[], index: number, dx: number): SkPath {
  'worklet';
  const [a, b, c, d] = backdropPanelOutline({ width, height, cut: CUT, leans }, index);
  const edge = index < leans.length ? 1 : 0;
  return Skia.Path.Polygon(
    [
      { x: a.x + dx, y: a.y },
      { x: b.x + edge + dx, y: b.y },
      { x: c.x + edge + dx, y: c.y },
      { x: d.x + dx, y: d.y },
    ],
    true,
  );
}

function fillPaint(color: string, alpha = 1): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  paint.setAlphaf(alpha);
  return paint;
}

function shaderPaint(shader: SkShader, blend: BlendMode = BlendMode.SrcOver): SkPaint {
  const paint = Skia.Paint();
  paint.setShader(shader);
  paint.setBlendMode(blend);
  return paint;
}

function blurPaint(color: string, alpha: number, sigma: number): SkPaint {
  const paint = fillPaint(color, alpha);
  paint.setImageFilter(Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Decal, null));
  return paint;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, colors: string[], positions: number[]): SkShader {
  const matrix = Skia.Matrix().translate(cx, cy).scale(rx, ry);
  return Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, 1, colors.map((color) => Skia.Color(color)), positions, TileMode.Clamp, matrix);
}

const CLEAR = 'rgba(0,0,0,0)';

interface PanelInk {
  id: string;
  left: number;
  url: boolean;
  image: SkImage | null;
  sample: FrameSize | null;
  framing: BackdropFraming;
  grade: SkPaint;
  back: SkPaint;
  fill: SkPaint;
  shade: SkPaint;
}

interface BackdropPlan {
  width: number;
  height: number;
  box: FrameSize;
  leans: readonly number[];
  panels: PanelInk[];
  fade: SkPaint;
  hole: SkPaint;
  cast: SkPaint;
  wholeShadow: SkPaint;
  bg: SkPaint;
  white: SkPaint | null;
  shade: SkPaint;
  grain: SkPaint | null;
}

function drawPanel(canvas: SkCanvas, plan: BackdropPlan, panel: PanelInk, index: number, leans: readonly number[], now: BackdropFraming) {
  'worklet';
  const { width, height, box } = plan;
  if (index > 0) canvas.drawPath(outlinePath(width, height, leans, index, -5), plan.cast);
  canvas.save();
  canvas.clipPath(outlinePath(width, height, leans, index, 0), ClipOp.Intersect, true);
  const full = Skia.XYWHRect(0, 0, width, height);
  if (panel.url) {
    canvas.drawRect(full, panel.fill);
    const { image, sample } = panel;
    if (image && sample) {
      const source = Skia.XYWHRect(0, 0, image.width(), image.height());
      const place = (r: BackdropRect) => Skia.XYWHRect(panel.left + r.x, r.y, r.width, r.height);
      if (backdropLeavesGaps(now.zoom)) {
        const whole = backdropWholeRect(box, sample, now, CUT);
        const wholeRect = place(whole);
        canvas.drawImageRectOptions(image, source, place(backdropBackRect(box, sample)), FilterMode.Linear, MipmapMode.None, panel.back);
        canvas.drawRect(wholeRect, plan.wholeShadow);
        canvas.drawImageRectOptions(image, source, wholeRect, FilterMode.Linear, MipmapMode.None, panel.grade);
      } else {
        canvas.drawImageRectOptions(image, source, place(backdropCoverRect(box, sample, now)), FilterMode.Linear, MipmapMode.None, panel.grade);
      }
    }
  } else {
    canvas.drawRect(Skia.XYWHRect(panel.left, 0, box.width, height), panel.fill);
  }
  canvas.drawRect(Skia.XYWHRect(panel.left, 0, box.width, height), panel.shade);
  canvas.restore();
}

function drawBackdrop(plan: BackdropPlan, live: BackdropLive | undefined) {
  'worklet';
  const { width, height } = plan;
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, width, height);
  const canvas = recorder.beginRecording(bounds);
  const moving = live ? live.framing.get() : null;
  const leans = (live ? live.leans.get() : null) ?? plan.leans;
  canvas.saveLayer();
  canvas.saveLayer();
  for (let index = 0; index < plan.panels.length; index++) {
    const panel = plan.panels[index];
    drawPanel(canvas, plan, panel, index, leans, moving && moving.id === panel.id ? moving.framing : panel.framing);
  }
  canvas.drawRect(bounds, plan.bg);
  if (plan.white) canvas.drawRect(bounds, plan.white);
  canvas.drawRect(bounds, plan.shade);
  canvas.drawRect(bounds, plan.hole);
  canvas.restore();
  canvas.drawRect(bounds, plan.fade);
  canvas.restore();
  if (plan.grain) canvas.drawRect(bounds, plan.grain);
  return recorder.finishRecordingAsPicture();
}

function Scene({ plan, live }: { plan: BackdropPlan; live: BackdropLive | undefined }) {
  const picture = useDerivedValue(() => drawBackdrop(plan, live));
  return <Picture picture={picture} />;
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
  const images = useSkiaImages(hrefs);
  const grainImage = useGrain();
  const color = toRgb(backdropToneColor(tone, accent));
  const tint = backdropToneTints(tone) && intensity > 0 ? color : null;
  const slots: ReadonlyArray<Partial<BackdropPanel>> = panels.length ? panels : BLANK_SHADES.map(() => ({}));
  const count = slots.length;
  const leans = useMemo(() => backdropLeans(count, seed, cuts), [count, seed, cuts]);
  const levels = found.map((sample) => backdropLevel(sample?.tone)).join(',');
  const key = [width, height, dark, bg, color?.join(','), tint?.join(','), intensity, tone.depth, levels, hrefs.join('|'), panels.map((panel) => panel.id ?? '').join('|'), JSON.stringify(panels.map((panel) => panel.framing)), found.map((sample) => (sample ? `${sample.width}x${sample.height}` : '-')).join(','), images.map((image) => (image ? 1 : 0)).join(''), grainImage ? 1 : 0, leans.join(',')].join('#');
  const plan = useMemo<BackdropPlan>(() => {
    const share = width / count;
    const box = { width: share + 4 * CUT, height };
    const lift = rgbText(LIFT);
    const shadeStops = [0, 0.55, 1];
    const ink = bounded(slots, FEW_MAX).map(({ id, url, framing = DEFAULT_FRAMING }, index): PanelInk => {
      const left = index * share - 2 * CUT;
      const level = backdropLevel(found[index]?.tone);
      const grade = Skia.Paint();
      grade.setColorFilter(Skia.ColorFilter.MakeMatrix(gradeMatrix(tone.depth, level, tint, intensity / 100)));
      const back = Skia.Paint();
      back.setImageFilter(
        Skia.ImageFilter.MakeColorFilter(
          Skia.ColorFilter.MakeMatrix(gradeMatrix(tone.depth, level, tint, intensity / 100, BACKDROP_GAPS_DIM)),
          Skia.ImageFilter.MakeBlur(BACKDROP_GAPS_BLUR, BACKDROP_GAPS_BLUR, TileMode.Decal, null),
        ),
      );
      let fill: SkPaint;
      if (url) fill = fillPaint(lift);
      else {
        const base = color ?? [0.5, 0.5, 0.5];
        const strength = BLANK_SHADES[index] ?? 1;
        const from = Skia.Color(rgbText(mixRgb(base, BLANK_BASE, (95 * strength) / 100)));
        const to = Skia.Color(rgbText(mixRgb(base, BLANK_BASE, (38 * strength) / 100)));
        const matrix = Skia.Matrix().translate(left, 0).scale(box.width, height);
        fill = shaderPaint(Skia.Shader.MakeLinearGradient({ x: 0.33, y: 0 }, { x: 0.67, y: 1 }, [from, to, to], [0, 0.85, 1], TileMode.Clamp, matrix));
      }
      const shade = shaderPaint(ellipse(left + box.width / 2, 0.45 * height, 0.8 * box.width, 0.8 * height, [CLEAR, CLEAR, 'rgba(0,0,0,0.25)'], shadeStops));
      const sample = url ? found[index] : null;
      return { id: id ?? `${index}`, left, url: Boolean(url), image: images[index] ?? null, sample: sample ?? null, framing, grade, back, fill, shade };
    });
    const white = 'rgba(255,255,255,1)';
    const clear = 'rgba(255,255,255,0)';
    const fade = Skia.Shader.MakeLinearGradient({ x: 0, y: height }, { x: 0, y: height - PORTRAIT * COVER_CURVE.side }, [Skia.Color(clear), Skia.Color(white)], null, TileMode.Clamp);
    const hole = ellipse(width / 2, height, PORTRAIT * COVER_CURVE.radiusX, PORTRAIT * COVER_CURVE.radiusY, [clear, clear, white], [0, COVER_CURVE.clear, 1]);
    let tile: SkPaint | null = null;
    if (grainImage) {
      const masked = Skia.Shader.MakeBlend(BlendMode.DstIn, Skia.Shader.MakeBlend(BlendMode.DstIn, grainImage.makeShaderOptions(TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, MipmapMode.None), fade), hole);
      tile = shaderPaint(masked, BlendMode.Overlay);
      tile.setAlphaf(BACKDROP_GRAIN.opacity);
    }
    return {
      width,
      height,
      box,
      leans,
      panels: ink,
      fade: shaderPaint(fade, BlendMode.DstIn),
      hole: shaderPaint(hole, BlendMode.DstIn),
      cast: blurPaint('#000000', 0.6, 4.5),
      wholeShadow: blurPaint('#000000', BACKDROP_WHOLE_SHADOW.opacity, BACKDROP_WHOLE_SHADOW.blur / 2),
      bg: fillPaint(bg, 0.1),
      white: dark ? null : fillPaint('#ffffff', 0.2),
      shade: shaderPaint(ellipse(width / 2, 0.4 * height, 0.5 * width, 0.5 * height, [CLEAR, CLEAR, `rgba(0,0,0,${dark ? 0.22 : 0.06})`], [0, 0.6, 1])),
      grain: tile,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width, height, isolation: 'isolate' }}>
      <Canvas pointerEvents="none" style={{ width, height }}>
        <Scene plan={plan} live={live} />
      </Canvas>
    </View>
  );
}
