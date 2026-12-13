import { memo, useEffect, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import {
  AlphaType,
  BlendMode,
  BlurStyle,
  Canvas,
  ClipOp,
  ColorType,
  FilterMode,
  MipmapMode,
  PaintStyle,
  Picture,
  Skia,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  type SkPath,
  type SkShader,
} from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import {
  BACKDROP_GAPS_BLUR,
  BACKDROP_GAPS_DIM,
  BACKDROP_GRAIN,
  BACKDROP_WHOLE_SHADOW,
  COVER_CURVE,
  COVER_LIFT,
  COVER_SAMPLE_READ,
  DEFAULT_COVER_LOOK,
  DEFAULT_FRAMING,
  backdropBackRect,
  backdropCoverRect,
  backdropGrainUri,
  backdropLeans,
  backdropLeavesGaps,
  backdropPanelOutline,
  backdropToneColor,
  coverColorMatrix,
  coverGrade,
  coverPalette,
  coverToneOfPixels,
  backdropWholeRect,
  type BackdropFraming,
  type BackdropRect,
  type CoverLook,
  type CoverPalette,
  type FrameSize,
} from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { REM } from '@/theme';
import { mixRgb, rgbText, toRgb, type Rgb } from './color';
import { bounded, FEW_MAX } from '@/ui/bounded';

export const PORTRAIT = 5.5 * REM;
export const CUT = 3 * REM;
const OVERHANG = 0.64;
const BLANK_SHADES = [0.5, 0.82, 0.62, 1, 0.55];
const BLANK_BASE: Rgb = [18 / 255, 25 / 255, 28 / 255];
const DRAW_EDGE_MAX = 1280;
const BACK_SHRINK = 8;
const SELECTION = { width: 5, edge: 8 } as const;

export function useBackdropBand() {
  const { height } = useWindowDimensions();
  const band = Math.min(13 * REM, Math.max(9 * REM, height * 0.22));
  return { band, height: band + PORTRAIT * OVERHANG };
}

export interface BackdropPanel {
  id?: string;
  url: string;
  framing?: BackdropFraming;
  look?: CoverLook;
  light?: number | null;
}

export interface BackdropLive {
  framing: SharedValue<{ id: string; framing: BackdropFraming } | null>;
  leans: SharedValue<number[] | null>;
  selected: SharedValue<number>;
}

export interface CoverArt extends FrameSize {
  image: SkImage;
  back: SkImage | null;
  luminance: number | null;
}

const ART_MAX = 24;
const arts = new Map<string, CoverArt>();
const loading = new Map<string, Promise<CoverArt | null>>();

function shrunk(image: SkImage, width: number, height: number, blur = 0): SkImage | null {
  const surface = Skia.Surface.Make(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  if (!surface) return null;
  const paint = Skia.Paint();
  if (blur > 0) paint.setImageFilter(Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Clamp, null));
  surface.getCanvas().drawImageRectOptions(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(0, 0, width, height), FilterMode.Linear, MipmapMode.Linear, paint);
  surface.flush();
  const snap = surface.makeImageSnapshot().makeNonTextureImage();
  surface.dispose();
  return snap;
}

function luminanceOf(image: SkImage): number | null {
  const { width, height } = COVER_SAMPLE_READ;
  const small = shrunk(image, width, height);
  const pixels = small?.readPixels(0, 0, { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
  return pixels instanceof Uint8Array ? (coverToneOfPixels(pixels, width, height)?.luminance ?? null) : null;
}

function prepare(decoded: SkImage): CoverArt {
  const width = decoded.width();
  const height = decoded.height();
  const scale = Math.min(1, DRAW_EDGE_MAX / Math.max(width, height));
  const image = scale < 1 ? (shrunk(decoded, width * scale, height * scale) ?? decoded) : decoded;
  const back = shrunk(decoded, Math.max(8, (width * scale) / BACK_SHRINK), Math.max(8, (height * scale) / BACK_SHRINK), BACKDROP_GAPS_BLUR / BACK_SHRINK);
  return { image, back, width, height, luminance: luminanceOf(decoded) };
}

export function loadCoverArt(url: string): Promise<CoverArt | null> {
  const cached = arts.get(url);
  if (cached) return Promise.resolve(cached);
  let request = loading.get(url);
  if (!request) {
    request = Skia.Data.fromURI(url)
      .then((data) => {
        const decoded = Skia.Image.MakeImageFromEncoded(data);
        if (!decoded) return null;
        const art = prepare(decoded);
        arts.set(url, art);
        const oldest = arts.size > ART_MAX ? arts.keys().next().value : undefined;
        if (oldest !== undefined) arts.delete(oldest);
        return art;
      })
      .catch(() => null)
      .finally(() => loading.delete(url));
    loading.set(url, request);
  }
  return request;
}

export function useCoverArt(urls: readonly string[]): (CoverArt | null)[] {
  const key = urls.join('\n');
  const [held, setHeld] = useState<ReadonlyMap<string, CoverArt>>(() => new Map());
  useEffect(() => {
    let alive = true;
    for (const url of key ? key.split('\n') : []) {
      void loadCoverArt(url).then((art) => {
        if (alive && art) setHeld((prev) => (prev.get(url) === art ? prev : new Map(prev).set(url, art)));
      });
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return urls.map((url) => held.get(url) ?? arts.get(url) ?? null);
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

function softPaint(color: string, alpha: number, sigma: number): SkPaint {
  const paint = fillPaint(color, alpha);
  paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, sigma, true));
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
  art: CoverArt | null;
  url: boolean;
  framing: BackdropFraming;
  fill: SkPaint;
  shade: SkPaint;
}

interface BackdropPlan {
  width: number;
  height: number;
  box: FrameSize;
  leans: readonly number[];
  panels: PanelInk[];
  mask: SkPaint;
  cast: SkPaint;
  wholeShadow: SkPaint;
  bg: SkPaint;
  white: SkPaint | null;
  shade: SkPaint;
  grain: SkPaint | null;
  selection: SkPaint;
  selectionEdge: SkPaint;
}

interface PanelGrade {
  matrix: number[];
  back: number[];
}

function gradePaints(grades: readonly PanelGrade[]) {
  'worklet';
  return grades.map((grade) => {
    const front = Skia.Paint();
    front.setColorFilter(Skia.ColorFilter.MakeMatrix(grade.matrix));
    const back = Skia.Paint();
    back.setColorFilter(Skia.ColorFilter.MakeMatrix(grade.back));
    return { front, back };
  });
}

function drawPanel(canvas: SkCanvas, plan: BackdropPlan, panel: PanelInk, paints: { front: SkPaint; back: SkPaint } | undefined, index: number, leans: readonly number[], now: BackdropFraming) {
  'worklet';
  const { width, height, box } = plan;
  if (index > 0) canvas.drawPath(outlinePath(width, height, leans, index, -5), plan.cast);
  canvas.save();
  canvas.clipPath(outlinePath(width, height, leans, index, 0), ClipOp.Intersect, true);
  const art = panel.art;
  if (panel.url) {
    canvas.drawRect(Skia.XYWHRect(panel.left, 0, box.width, height), panel.fill);
    if (art && paints) {
      const source = Skia.XYWHRect(0, 0, art.image.width(), art.image.height());
      const place = (r: BackdropRect) => Skia.XYWHRect(panel.left + r.x, r.y, r.width, r.height);
      if (backdropLeavesGaps(now.zoom)) {
        const whole = place(backdropWholeRect(box, art, now, CUT));
        if (art.back) canvas.drawImageRectOptions(art.back, Skia.XYWHRect(0, 0, art.back.width(), art.back.height()), place(backdropBackRect(box, art)), FilterMode.Linear, MipmapMode.None, paints.back);
        canvas.drawRect(whole, plan.wholeShadow);
        canvas.drawImageRectOptions(art.image, source, whole, FilterMode.Linear, MipmapMode.None, paints.front);
      } else {
        canvas.drawImageRectOptions(art.image, source, place(backdropCoverRect(box, art, now)), FilterMode.Linear, MipmapMode.None, paints.front);
      }
    }
  } else {
    canvas.drawRect(Skia.XYWHRect(panel.left, 0, box.width, height), panel.fill);
  }
  canvas.drawRect(Skia.XYWHRect(panel.left, 0, box.width, height), panel.shade);
  canvas.restore();
}

function drawSelection(canvas: SkCanvas, plan: BackdropPlan, index: number, leans: readonly number[]) {
  'worklet';
  if (index < 0 || index >= plan.panels.length) return;
  const outline = outlinePath(plan.width, plan.height, leans, index, 0);
  canvas.save();
  canvas.clipPath(outline, ClipOp.Intersect, true);
  canvas.drawPath(outline, plan.selectionEdge);
  canvas.drawPath(outline, plan.selection);
  canvas.restore();
}

function drawBackdrop(plan: BackdropPlan, paints: ReadonlyArray<{ front: SkPaint; back: SkPaint }>, live: BackdropLive | undefined) {
  'worklet';
  const { width, height } = plan;
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, width, height);
  const canvas = recorder.beginRecording(bounds);
  const moving = live ? live.framing.get() : null;
  const leans = (live ? live.leans.get() : null) ?? plan.leans;
  canvas.saveLayer();
  for (let index = 0; index < plan.panels.length; index++) {
    const panel = plan.panels[index];
    drawPanel(canvas, plan, panel, paints[index], index, leans, moving && moving.id === panel.id ? moving.framing : panel.framing);
  }
  canvas.drawRect(bounds, plan.bg);
  if (plan.white) canvas.drawRect(bounds, plan.white);
  canvas.drawRect(bounds, plan.shade);
  canvas.drawRect(bounds, plan.mask);
  canvas.restore();
  if (plan.grain) canvas.drawRect(bounds, plan.grain);
  if (live) drawSelection(canvas, plan, live.selected.get(), leans);
  return recorder.finishRecordingAsPicture();
}

function Scene({ plan, grades, live }: { plan: BackdropPlan; grades: SharedValue<PanelGrade[]>; live: BackdropLive | undefined }) {
  const paints = useDerivedValue(() => gradePaints(grades.get()));
  const picture = useDerivedValue(() => drawBackdrop(plan, paints.get(), live));
  return <Picture picture={picture} />;
}

function gradesOf(panels: readonly BackdropPanel[], arts: readonly (CoverArt | null)[], accent: string): PanelGrade[] {
  return panels.map((panel, index) => {
    const grade = coverGrade(panel.look ?? DEFAULT_COVER_LOOK, panel.light ?? arts[index]?.luminance ?? null, accent);
    return { matrix: coverColorMatrix(grade), back: coverColorMatrix(grade, BACKDROP_GAPS_DIM) };
  });
}

export const ProfileBackdrop = memo(function ProfileBackdrop({
  panels,
  seed,
  cuts,
  whole = DEFAULT_COVER_LOOK,
  palette: given,
  width,
  height,
  live,
}: {
  panels: readonly BackdropPanel[];
  seed: string;
  cuts?: readonly number[] | null;
  whole?: CoverLook;
  palette?: CoverPalette;
  width: number;
  height: number;
  live?: BackdropLive;
}) {
  const palette = given ?? coverPalette(null);
  const accent = palette.accent;
  const hrefs = panels.map((panel) => imageUrl(panel.url) ?? panel.url);
  const found = useCoverArt(hrefs);
  const grainImage = useGrain();
  const blank = coverGrade(whole, null, accent);
  const tone = blank.tone;
  const blankColor = tone ? toRgb(backdropToneColor(tone, accent)) : null;
  const slots: ReadonlyArray<Partial<BackdropPanel>> = panels.length ? panels : BLANK_SHADES.map(() => ({}));
  const count = slots.length;
  const leans = useMemo(() => backdropLeans(count, seed, cuts), [count, seed, cuts]);
  const gradeKey = JSON.stringify([panels.map((panel) => [panel.look, panel.light]), found.map((art) => art?.luminance ?? null), accent]);
  const initial = useMemo(() => gradesOf(panels, found, accent), [gradeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const grades = useSharedValue(initial);
  useEffect(() => {
    grades.set(initial);
  }, [grades, initial]);
  const key = [width, height, palette.dark, palette.bg, blankColor?.join(','), hrefs.join('|'), panels.map((panel) => panel.id ?? '').join('|'), JSON.stringify(panels.map((panel) => panel.framing)), found.map((art) => (art ? `${art.width}x${art.height}` : '-')).join(','), grainImage ? 1 : 0, leans.join(',')].join('#');
  const plan = useMemo<BackdropPlan>(() => {
    const share = width / count;
    const box = { width: share + 4 * CUT, height };
    const lift = rgbText(COVER_LIFT);
    const shadeStops = [0, 0.55, 1];
    const ink = bounded(slots, FEW_MAX).map(({ id, url, framing = DEFAULT_FRAMING }, index): PanelInk => {
      const left = index * share - 2 * CUT;
      let fill: SkPaint;
      if (url) fill = fillPaint(lift);
      else {
        const base = blankColor ?? [0.5, 0.5, 0.5];
        const strength = BLANK_SHADES[index] ?? 1;
        const from = Skia.Color(rgbText(mixRgb(base, BLANK_BASE, (95 * strength) / 100)));
        const to = Skia.Color(rgbText(mixRgb(base, BLANK_BASE, (38 * strength) / 100)));
        const matrix = Skia.Matrix().translate(left, 0).scale(box.width, height);
        fill = shaderPaint(Skia.Shader.MakeLinearGradient({ x: 0.33, y: 0 }, { x: 0.67, y: 1 }, [from, to, to], [0, 0.85, 1], TileMode.Clamp, matrix));
      }
      const shade = shaderPaint(ellipse(left + box.width / 2, 0.45 * height, 0.8 * box.width, 0.8 * height, [CLEAR, CLEAR, 'rgba(0,0,0,0.25)'], shadeStops));
      return { id: id ?? `${index}`, left, url: Boolean(url), art: url ? (found[index] ?? null) : null, framing, fill, shade };
    });
    const white = 'rgba(255,255,255,1)';
    const clear = 'rgba(255,255,255,0)';
    const fade = Skia.Shader.MakeLinearGradient({ x: 0, y: height }, { x: 0, y: height - PORTRAIT * COVER_CURVE.side }, [Skia.Color(clear), Skia.Color(white)], null, TileMode.Clamp);
    const hole = ellipse(width / 2, height, PORTRAIT * COVER_CURVE.radiusX, PORTRAIT * COVER_CURVE.radiusY, [clear, clear, white], [0, COVER_CURVE.clear, 1]);
    const mask = Skia.Shader.MakeBlend(BlendMode.DstIn, fade, hole);
    let tile: SkPaint | null = null;
    if (grainImage) {
      tile = shaderPaint(Skia.Shader.MakeBlend(BlendMode.DstIn, grainImage.makeShaderOptions(TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, MipmapMode.None), mask), BlendMode.Overlay);
      tile.setAlphaf(BACKDROP_GRAIN.opacity);
    }
    const stroke = (color: string, alpha: number, widthPx: number) => {
      const paint = fillPaint(color, alpha);
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(widthPx);
      return paint;
    };
    return {
      width,
      height,
      box,
      leans,
      panels: ink,
      mask: shaderPaint(mask, BlendMode.DstIn),
      cast: softPaint('#000000', 0.6, 4.5),
      wholeShadow: softPaint('#000000', BACKDROP_WHOLE_SHADOW.opacity, BACKDROP_WHOLE_SHADOW.blur / 2),
      bg: fillPaint(palette.bg, 0.1),
      white: palette.dark ? null : fillPaint('#ffffff', 0.2),
      shade: shaderPaint(ellipse(width / 2, 0.4 * height, 0.5 * width, 0.5 * height, [CLEAR, CLEAR, `rgba(0,0,0,${palette.dark ? 0.22 : 0.06})`], [0, 0.6, 1])),
      grain: tile,
      selection: stroke(palette.accent, 1, SELECTION.width),
      selectionEdge: stroke('#000000', 0.5, SELECTION.edge),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width, height, isolation: 'isolate' }}>
      <Canvas pointerEvents="none" style={{ width, height }}>
        <Scene plan={plan} grades={grades} live={live} />
      </Canvas>
    </View>
  );
});
