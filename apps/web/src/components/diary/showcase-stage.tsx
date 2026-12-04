"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Minus, MoveHorizontal, Plus, RotateCcw, X } from "lucide-react";
import {
  backdropLeans,
  backdropPanelAt,
  backdropPanelFrame,
  backdropPanelOutline,
  CUT_LIMIT,
  cutGrip,
  cutGripAt,
  DEFAULT_FRAMING,
  FRAMING_ZOOM_MAX,
  framingAfterPan,
  framingAfterZoom,
  framingZoomMin,
  leanAfterDrag,
  leanCut,
  type BackdropBand,
  type BackdropFraming,
  type BackdropTone,
  type FramePoint,
  type FrameSize,
} from "@clube-do-jogo/domain";
import { IconButton } from "@/components/ui/button";
import { usePanZoom } from "@/hooks/use-pan-zoom";
import { cn } from "@/lib/utils";
import { BACKDROP_CUT, IDENTITY_IN_BACKDROP, ProfileBackdrop } from "./profile-backdrop";

export interface StagePanel {
  id: string;
  title: string;
  url: string;
  framing: BackdropFraming;
}

const KEY_STEP = 8;
const ZOOM_STEP = 1.15;
const CUT_STEP = 0.1;
const GRIP_REACH = 24;
const FALLBACK_HEIGHT = 224;

const sameFraming = (a: BackdropFraming, b: BackdropFraming) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;

function useImageSizes(urls: readonly string[]) {
  const [sizes, setSizes] = useState<Record<string, FrameSize>>({});
  const key = urls.join("\n");
  useEffect(() => {
    let current = true;
    for (const url of key ? key.split("\n") : []) {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => {
        if (current && image.naturalWidth > 0)
          setSizes((known) => (known[url] ? known : { ...known, [url]: { width: image.naturalWidth, height: image.naturalHeight } }));
      };
      image.src = url;
    }
    return () => {
      current = false;
    };
  }, [key]);
  return sizes;
}

function useStageSize(
  outer: RefObject<HTMLElement | null>,
  identity: RefObject<HTMLElement | null>,
  frameRef: RefObject<HTMLElement | null> | undefined,
) {
  const [size, setSize] = useState({ outer: 0, bottom: 0, frame: { width: 0, height: 0 } });
  useLayoutEffect(() => {
    const read = () => {
      const width = outer.current?.getBoundingClientRect().width ?? 0;
      const rect = frameRef?.current?.getBoundingClientRect();
      const frame = rect && rect.width > 0 && rect.height > 0 ? { width: rect.width, height: rect.height } : { width, height: FALLBACK_HEIGHT };
      const name = identity.current;
      const bottom = Math.max(frame.height, name ? name.offsetTop + name.offsetHeight : 0);
      setSize((last) =>
        last.outer === width && last.bottom === bottom && last.frame.width === frame.width && last.frame.height === frame.height
          ? last
          : { outer: width, bottom, frame },
      );
    };
    read();
    const observer = new ResizeObserver(read);
    if (outer.current) observer.observe(outer.current);
    if (identity.current) observer.observe(identity.current);
    if (frameRef?.current) observer.observe(frameRef.current);
    return () => observer.disconnect();
  }, [outer, identity, frameRef]);
  return size;
}

export function ShowcaseStage({
  panels,
  seed,
  cuts,
  tone,
  intensity,
  selected,
  frameRef,
  identity,
  onSelect,
  onFraming,
  onCuts,
  onRemove,
}: {
  panels: readonly StagePanel[];
  seed: string;
  cuts: number[] | null;
  tone: BackdropTone;
  intensity: number;
  selected: string | null;
  frameRef?: RefObject<HTMLElement | null>;
  identity: ReactNode;
  onSelect: (id: string | null) => void;
  onFraming: (id: string, framing: BackdropFraming) => void;
  onCuts: (cuts: number[] | null) => void;
  onRemove: (id: string) => void;
}) {
  const hintId = useId();
  const clipId = useId();
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const cutProbe = useRef<HTMLSpanElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const identityRef = useRef<HTMLDivElement>(null);
  const size = useStageSize(outer, identityRef, frameRef);
  const [cut, setCut] = useState(48);
  const images = useImageSizes(panels.map((panel) => panel.url));
  const scale = size.frame.width > 0 && size.outer > 0 ? size.outer / size.frame.width : 1;
  const band: BackdropBand = {
    width: size.frame.width,
    height: size.frame.height,
    cut,
    leans: backdropLeans(panels.length, seed, cuts),
  };

  useLayoutEffect(() => {
    const width = cutProbe.current?.offsetWidth;
    if (width && width !== cut) setCut(width);
  }, [cut, size]);

  const latest = useRef({ panels, band, scale, images, onSelect, onFraming, onCuts });
  useEffect(() => {
    latest.current = { panels, band, scale, images, onSelect, onFraming, onCuts };
  });
  const active = useRef<{ id: string; index: number; start: BackdropFraming } | null>(null);
  const turning = useRef<{ index: number; lean: number } | null>(null);

  const toBand = (point: FramePoint) => {
    const rect = inner.current?.getBoundingClientRect();
    const { scale: current } = latest.current;
    return rect ? { x: (point.x - rect.left) / current, y: (point.y - rect.top) / current } : point;
  };
  const gripAt = (point: FramePoint) => cutGripAt(latest.current.band, toBand(point), GRIP_REACH / latest.current.scale);
  const panelAt = (point: FramePoint) => {
    const { panels: list, band: geometry } = latest.current;
    if (!list.length) return null;
    const index = backdropPanelAt(geometry, toBand(point));
    return list[index] ? { panel: list[index], index } : null;
  };
  const frameOf = (index: number) => backdropPanelFrame(latest.current.band, index);
  const imageOf = (panel: StagePanel) => latest.current.images[panel.url] ?? null;
  const zoomAt = (panel: StagePanel, index: number, from: BackdropFraming, zoom: number, at?: FramePoint) => {
    const frame = frameOf(index);
    const local = at ? toBand(at) : null;
    const point = local
      ? { x: local.x - frame.left, y: local.y }
      : { x: frame.width / 2, y: Math.min(frame.height, latest.current.band.height) / 2 };
    return framingAfterZoom(from, zoom, point, frame, imageOf(panel));
  };
  const focusPanel = (id: string) => buttons.current.get(id)?.focus({ preventScroll: true });

  const surfaceRef = usePanZoom({
    onStart: (at) => {
      const grip = gripAt(at);
      if (grip !== null) {
        turning.current = { index: grip, lean: latest.current.band.leans[grip] };
        latest.current.onSelect(null);
        return true;
      }
      const hit = panelAt(at);
      if (!hit) return false;
      active.current = { id: hit.panel.id, index: hit.index, start: hit.panel.framing };
      latest.current.onSelect(hit.panel.id);
      focusPanel(hit.panel.id);
      return true;
    },
    onRebase: () => {
      if (turning.current) turning.current.lean = latest.current.band.leans[turning.current.index];
      const current = active.current;
      if (!current) return;
      const panel = latest.current.panels.find((item) => item.id === current.id);
      if (panel) current.start = panel.framing;
    },
    onChange: ({ origin, pan, scale: pinch }) => {
      const turn = turning.current;
      if (turn) {
        const { band: geometry, scale: current } = latest.current;
        latest.current.onCuts(leanCut(geometry.leans, turn.index, leanAfterDrag(geometry, turn.lean, pan.x / current)));
        return;
      }
      const current = active.current;
      const panel = current && latest.current.panels.find((item) => item.id === current.id);
      if (!current || !panel) return;
      const zoomed = pinch !== 1 ? zoomAt(panel, current.index, current.start, current.start.zoom * pinch, origin) : current.start;
      const factor = latest.current.scale;
      const next = framingAfterPan(zoomed, { x: pan.x / factor, y: pan.y / factor }, frameOf(current.index), imageOf(panel));
      latest.current.onFraming(panel.id, next);
    },
    onEnd: () => {
      active.current = null;
      turning.current = null;
    },
    onWheelZoom: (factor, at) => {
      const hit = panelAt(at);
      if (!hit) return;
      latest.current.onSelect(hit.panel.id);
      latest.current.onFraming(hit.panel.id, zoomAt(hit.panel, hit.index, hit.panel.framing, hit.panel.framing.zoom * factor, at));
    },
    onDoubleTap: (at) => {
      if (gripAt(at) !== null) return;
      const hit = panelAt(at);
      if (hit) latest.current.onFraming(hit.panel.id, DEFAULT_FRAMING);
    },
  });

  const selectedIndex = panels.findIndex((panel) => panel.id === selected);
  const current = selectedIndex >= 0 ? panels[selectedIndex] : null;

  const zoomBy = (panel: StagePanel, index: number, factor: number) =>
    onFraming(panel.id, zoomAt(panel, index, panel.framing, panel.framing.zoom * factor));

  const onPanelKey = (event: KeyboardEvent<HTMLButtonElement>, panel: StagePanel, index: number) => {
    const step = event.shiftKey ? KEY_STEP * 4 : KEY_STEP;
    const arrows: Record<string, FramePoint> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const arrow = arrows[event.key];
    if (arrow) onFraming(panel.id, framingAfterPan(panel.framing, arrow, frameOf(index), imageOf(panel)));
    else if (event.key === "+" || event.key === "=") zoomBy(panel, index, ZOOM_STEP);
    else if (event.key === "-" || event.key === "_") zoomBy(panel, index, 1 / ZOOM_STEP);
    else if (event.key === "0") onFraming(panel.id, DEFAULT_FRAMING);
    else return;
    event.preventDefault();
  };

  const onCutKey = (event: KeyboardEvent, index: number) => {
    const step = { ArrowLeft: -CUT_STEP, ArrowDown: -CUT_STEP, ArrowRight: CUT_STEP, ArrowUp: CUT_STEP }[event.key];
    if (!step) return;
    event.preventDefault();
    onCuts(leanCut(band.leans, index, band.leans[index] + step));
  };

  const outline = current ? backdropPanelOutline(band, selectedIndex) : null;
  const points = outline?.map((point) => `${point.x},${point.y}`).join(" ");
  const slot = panels.length ? band.width / panels.length : 0;

  return (
    <div className="relative z-30 -mx-4 bg-bg [@media(min-height:800px)]:sticky [@media(min-height:800px)]:top-0 shadow-[0_0.5px_0_var(--separator)]">
      <div ref={outer} className="relative w-full overflow-hidden" style={{ height: size.bottom * scale || FALLBACK_HEIGHT }}>
        <div
          ref={inner}
          className={cn("absolute left-0 top-0 origin-top-left", BACKDROP_CUT)}
          style={{ width: band.width || "100%", height: band.height || FALLBACK_HEIGHT, transform: `scale(${scale})` }}
        >
          <span ref={cutProbe} aria-hidden className="pointer-events-none absolute left-0 top-0 h-0 w-[var(--cut)]" />
          {panels.length ? (
            <>
              <ProfileBackdrop
                panels={panels}
                seed={seed}
                cuts={cuts}
                tone={tone}
                intensity={intensity}
                className="inset-0"
              />
              {points && (
                <svg
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  width={band.width}
                  height={band.height}
                  viewBox={`0 0 ${band.width} ${band.height}`}
                >
                  <defs>
                    <clipPath id={clipId}>
                      <polygon points={points} />
                    </clipPath>
                  </defs>
                  <polygon points={points} fill="none" stroke="rgb(0 0 0 / 0.5)" strokeWidth={8 / scale} clipPath={`url(#${clipId})`} />
                  <polygon points={points} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={5 / scale} clipPath={`url(#${clipId})`} />
                </svg>
              )}
              <div ref={surfaceRef} className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing">
                {panels.map((panel, index) => (
                  <button
                    key={panel.id}
                    ref={(el) => {
                      if (el) buttons.current.set(panel.id, el);
                      else buttons.current.delete(panel.id);
                    }}
                    type="button"
                    aria-pressed={panel.id === selected}
                    aria-label={`Enquadrar ${panel.title}`}
                    aria-describedby={hintId}
                    onFocus={() => onSelect(panel.id)}
                    onKeyDown={(event) => onPanelKey(event, panel, index)}
                    className="pointer-events-none absolute top-0 outline-none"
                    style={{ left: index * slot, width: slot, height: band.height }}
                  />
                ))}
                {band.leans.map((lean, index) => {
                  const grip = cutGrip(band, index);
                  return (
                    <span
                      key={index}
                      role="slider"
                      tabIndex={0}
                      aria-label={`Inclinação do corte ${index + 1}`}
                      aria-valuemin={-CUT_LIMIT}
                      aria-valuemax={CUT_LIMIT}
                      aria-valuenow={Math.round(lean * 100)}
                      onKeyDown={(event) => onCutKey(event, index)}
                      className="pointer-events-none absolute -ml-3 -mt-3 grid size-6 place-items-center rounded-full bg-[rgb(0_0_0/0.6)] text-[rgb(255_255_255)] shadow-[0_0_0_1.5px_rgb(255_255_255/0.85)]"
                      style={{ left: grip.x, top: grip.y, transform: `scale(${1 / scale})` }}
                    >
                      <MoveHorizontal aria-hidden className="size-3.5" />
                    </span>
                  );
                })}
              </div>
              <p id={hintId} className="sr-only">
                Arraste para mover a imagem. Setas movem, mais e menos mudam o zoom, zero redefine.
              </p>
            </>
          ) : (
            <ProfileBackdrop panels={panels} seed={seed} tone={tone} intensity={intensity} className="inset-0" />
          )}
          <div
            ref={identityRef}
            inert
            aria-hidden
            className={cn("pointer-events-none absolute inset-x-0 px-4 pb-2 sm:px-8", IDENTITY_IN_BACKDROP)}
          >
            {identity}
          </div>
        </div>
      </div>
      <div className="flex min-h-12 items-center gap-1 pl-4 pr-2">
        {current ? (
          <>
            <span className="min-w-0 flex-1 truncate text-subhead font-medium text-label">{current.title}</span>
            <IconButton
              label="Diminuir zoom"
              variant="plain"
              disabled={current.framing.zoom <= framingZoomMin(backdropPanelFrame(band, selectedIndex), images[current.url])}
              onClick={() => zoomBy(current, selectedIndex, 1 / ZOOM_STEP)}
            >
              <Minus />
            </IconButton>
            <span className="tabular w-11 text-center text-footnote text-label-2">
              {Math.round(current.framing.zoom * 100)}%
            </span>
            <IconButton
              label="Aumentar zoom"
              variant="plain"
              disabled={current.framing.zoom >= FRAMING_ZOOM_MAX}
              onClick={() => zoomBy(current, selectedIndex, ZOOM_STEP)}
            >
              <Plus />
            </IconButton>
            <IconButton
              label={`Redefinir enquadramento de ${current.title}`}
              variant="plain"
              disabled={sameFraming(current.framing, DEFAULT_FRAMING)}
              onClick={() => onFraming(current.id, DEFAULT_FRAMING)}
            >
              <RotateCcw />
            </IconButton>
            <IconButton label={`Tirar ${current.title} do fundo`} variant="plain" onClick={() => onRemove(current.id)}>
              <X />
            </IconButton>
          </>
        ) : (
          <>
            <span className="flex-1 text-footnote text-label-2">
              {panels.length > 1 ? "Arraste um jogo para enquadrar e um ponto para inclinar o corte." : panels.length ? "Arraste o jogo para enquadrar." : null}
            </span>
            {cuts && panels.length > 1 && (
              <IconButton label="Voltar aos cortes automáticos" variant="plain" onClick={() => onCuts(null)}>
                <RotateCcw />
              </IconButton>
            )}
          </>
        )}
      </div>
    </div>
  );
}
