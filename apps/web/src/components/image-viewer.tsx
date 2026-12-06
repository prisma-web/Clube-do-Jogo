'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useBackDismiss } from '@/hooks/use-back-dismiss';
import { motionTokens, prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { carriedSpeed, dismissFrame, isDoubleTap, swipeTarget, TAP_DELAY_MS, verticalRelease } from './viewer-gestures';
import { findThumbnail, isOnScreen, revealInStrip, thumbnailFlight, thumbnailRadius, type Crop } from './viewer-thumbnail';

type Props = {
  title: string;
  images: string[];
  thumbnails?: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  captions?: ReadonlyArray<string | null | undefined>;
  onCaption?: (index: number) => void;
  action?: { label: string; icon: React.ReactNode; onSelect: (index: number) => void };
  onClosed?: () => void;
};

const GAP = 24;
const MAX_ZOOM = 4;
const FRAME_MARGIN = 72;
const DOUBLE_TAP_ZOOM = 2.5;
const FADED_SCALE = 0.92;
const COAST_SECONDS = 0.08;
const LANDED = { restDelta: 1, restSpeed: 20 };
const NO_CROP: Crop = { x: 0, y: 0, radius: 0 };
const { zoom: glide, zoomOut: flyOut, discloseOut: fadeOut, release: settle } = motionTokens;

export function ImageViewer(props: Props) {
  const [session, setSession] = useState<number | null>(props.open ? 1 : null);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession(current => (current ?? 0) + 1);
  }
  if (session === null || !props.images.length) return null;
  return <Viewer key={session} {...props} onExited={() => {
    setSession(current => (current === session ? null : current));
    props.onClosed?.();
  }} />;
}

function Viewer({ title, images, thumbnails = images, open, onOpenChange, activeIndex, onActiveIndexChange, captions, onCaption, action, onExited }: Props & { onExited: () => void }) {
  const last = images.length - 1;
  const clampIndex = (value: number) => Math.max(0, Math.min(last, value));
  const [index, setIndex] = useState(() => clampIndex(activeIndex));
  const [chrome, setChrome] = useState(true);
  const [size, setSize] = useState({ w: 0, h: 0, pad: 0 });
  const reduced = useMemo(() => prefersReducedMotion(), []);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const attachStage = useCallback((node: HTMLDivElement | null) => {
    stageRef.current = node;
    setStage(node);
  }, []);
  const contentRef = useRef<HTMLDivElement>(null);
  const activeImage = useRef<HTMLImageElement | null>(null);
  const sizeRef = useRef(size);
  const indexRef = useRef(index);

  const trackX = useMotionValue(0);
  const slideX = useMotionValue(0);
  const slideY = useMotionValue(0);
  const slideScale = useMotionValue(1);
  const slideOpacity = useMotionValue(1);
  const shade = useMotionValue(0);
  const cropped = useMotionValue(0);
  const crop = useRef(NO_CROP);
  const zoom = useMotionValue(1);
  const panX = useMotionValue(0);
  const panY = useMotionValue(0);
  const [zoomed, setZoomed] = useState(false);
  useMotionValueEvent(zoom, 'change', value => setZoomed(value > 1.01));

  const chromeOpacity = useTransform(shade, [0.6, 1], [0, 1]);
  const clipPath = useTransform(cropped, amount => {
    const { x, y, radius } = crop.current;
    if (amount <= 0.001 || (!x && !y && !radius)) return 'none';
    return `inset(${y * amount}px ${x * amount}px round ${radius * amount}px)`;
  });

  useLayoutEffect(() => {
    if (!stage) return;
    const measure = () => {
      const next = { w: stage.clientWidth, h: stage.clientHeight, pad: stage.clientWidth >= 640 ? FRAME_MARGIN : 0 };
      sizeRef.current = next;
      setSize(next);
    };
    measure();
    const observer = new ResizeObserver(() => {
      measure();
      zoom.set(1);
      panX.set(0);
      panY.set(0);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [panX, panY, stage, zoom]);

  const lifted = useRef<{ image: HTMLImageElement; visibility: string } | null>(null);
  const putBack = useCallback(() => {
    if (lifted.current) lifted.current.image.style.visibility = lifted.current.visibility;
    lifted.current = null;
  }, []);
  const lift = useCallback(() => {
    const image = findThumbnail(thumbnails, indexRef.current);
    if (image && image === lifted.current?.image) return image;
    putBack();
    if (!image) return null;
    revealInStrip(image);
    lifted.current = { image, visibility: image.style.visibility };
    image.style.visibility = 'hidden';
    return image;
  }, [thumbnails, putBack]);
  useEffect(() => putBack, [putBack]);

  const flightTo = useCallback((thumb: HTMLImageElement | null) => {
    const { w, h, pad } = sizeRef.current;
    const shown = activeImage.current;
    const source = shown?.naturalWidth ? shown : thumb;
    if (!thumb || !source?.naturalWidth || !w || !isOnScreen(thumb)) return null;
    return thumbnailFlight(
      { width: source.naturalWidth, height: source.naturalHeight },
      { width: w - 2 * pad, height: h - 2 * pad },
      { width: w, height: h },
      thumb.getBoundingClientRect(),
      thumbnailRadius(thumb),
    );
  }, []);

  const [leaving, setLeaving] = useState(false);
  const closing = !open || leaving;
  const exiting = useRef(false);
  const opened = useRef(false);
  const settled = useRef(false);
  useLayoutEffect(() => {
    if (!stage || opened.current) return;
    opened.current = true;
    const flight = reduced ? null : flightTo(findThumbnail(thumbnails, indexRef.current));
    if (flight) {
      crop.current = flight.crop;
      cropped.set(1);
      slideX.set(flight.x);
      slideY.set(flight.y);
      slideScale.set(flight.scale);
    } else {
      slideOpacity.set(0);
      slideScale.set(reduced ? 1 : FADED_SCALE);
    }
    const arrive = reduced ? { duration: 0.16 } : glide;
    for (const value of [slideX, slideY, cropped]) animate(value, 0, arrive);
    for (const value of [slideScale, slideOpacity]) animate(value, 1, arrive);
    animate(shade, 1, arrive).then(() => {
      if (exiting.current || !stage.isConnected) return;
      settled.current = true;
      lift();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);
  useEffect(() => {
    if (settled.current && !exiting.current) lift();
  }, [index, lift]);

  const latest = useRef({ open, onOpenChange, onExited });
  useEffect(() => {
    latest.current = { open, onOpenChange, onExited };
  });

  const leave = useCallback(async (speed?: { x: number; y: number }) => {
    if (exiting.current) return;
    exiting.current = true;
    setLeaving(true);
    for (const value of [trackX, slideX, slideY, slideScale, slideOpacity, shade, cropped, zoom, panX, panY]) value.stop();
    const thumb = reduced ? null : lift();
    const flight = flightTo(thumb);
    if (flight) {
      crop.current = flight.crop;
      const move = speed ? settle : flyOut;
      const carry = (value: MotionValue<number>, to: number, velocity = 0) =>
        animate(value, to, speed ? { ...settle, ...LANDED, velocity: carriedSpeed(velocity, to - value.get()) } : flyOut);
      for (const value of [trackX, panX, panY, shade]) animate(value, 0, move);
      animate(zoom, 1, move);
      animate(cropped, 1, move);
      animate(slideScale, flight.scale, move);
      await Promise.all([carry(slideX, flight.x, speed?.x), carry(slideY, flight.y, speed?.y)]);
      putBack();
      await Promise.race([thumb?.decode().catch(() => {}), new Promise(resolve => window.setTimeout(resolve, 100))]);
    } else {
      putBack();
      const { x, y } = speed ?? { x: 0, y: 0 };
      if (!reduced) {
        animate(slideX, slideX.get() + x * COAST_SECONDS, fadeOut);
        animate(slideY, slideY.get() + y * COAST_SECONDS, fadeOut);
        animate(slideScale, slideScale.get() * FADED_SCALE, fadeOut);
      }
      animate(slideOpacity, 0, fadeOut);
      await animate(shade, 0, fadeOut);
    }
    if (!stageRef.current) return;
    if (latest.current.open) latest.current.onOpenChange(false);
    if (flight) await animate(slideOpacity, 0, { duration: 0.09, ease: 'linear' });
    if (stageRef.current) latest.current.onExited();
  }, [cropped, flightTo, lift, panX, panY, putBack, reduced, shade, slideOpacity, slideScale, slideX, slideY, trackX, zoom]);

  useEffect(() => {
    if (!open) void leave();
  }, [leave, open]);
  const requestClose = useCallback(() => void leave(), [leave]);
  useBackDismiss(open, requestClose);

  const returnToRest = useCallback((speed = { x: 0, y: 0 }) => {
    if (reduced) {
      for (const value of [slideX, slideY]) value.set(0);
      for (const value of [slideScale, shade]) value.set(1);
      return;
    }
    animate(slideX, 0, { ...settle, velocity: carriedSpeed(speed.x, -slideX.get()) });
    animate(slideY, 0, { ...settle, velocity: carriedSpeed(speed.y, -slideY.get()) });
    animate(slideScale, 1, settle);
    animate(shade, 1, settle);
  }, [reduced, shade, slideScale, slideX, slideY]);

  const resetZoom = useCallback((animated: boolean) => {
    if (animated && !reduced) {
      animate(zoom, 1, settle);
      animate(panX, 0, settle);
      animate(panY, 0, settle);
    } else {
      zoom.set(1);
      panX.set(0);
      panY.set(0);
    }
  }, [panX, panY, reduced, zoom]);

  const reported = useRef(index);
  useEffect(() => {
    const next = clampIndex(activeIndex);
    if (!open) return;
    if (next !== reported.current) {
      reported.current = next;
      indexRef.current = next;
      setIndex(next);
      trackX.set(0);
      resetZoom(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, open]);

  const commit = useCallback((direction: number) => {
    const next = clampIndex(indexRef.current + direction);
    if (next === indexRef.current) return;
    indexRef.current = next;
    flushSync(() => setIndex(next));
    trackX.set(trackX.get() + direction * (sizeRef.current.w + GAP));
    zoom.set(1);
    panX.set(0);
    panY.set(0);
    reported.current = next;
    onActiveIndexChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onActiveIndexChange, panX, panY, trackX, zoom, last]);

  const go = useCallback((direction: number, velocity = 0) => {
    const next = indexRef.current + direction;
    if (next >= 0 && next <= last) commit(direction);
    if (reduced) trackX.set(0);
    else animate(trackX, 0, velocity ? { ...settle, velocity } : glide);
  }, [commit, last, reduced, trackX]);

  useEffect(() => {
    for (const offset of [-2, 2]) {
      const url = images[index + offset];
      if (url) new Image().src = url;
    }
  }, [images, index]);

  const bounds = useCallback((scale: number) => {
    const image = activeImage.current;
    const { w, h } = sizeRef.current;
    if (!image) return { x: 0, y: 0 };
    return { x: Math.max(0, (image.offsetWidth * scale - w) / 2), y: Math.max(0, (image.offsetHeight * scale - h) / 2) };
  }, []);
  const toStage = useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }, []);
  const zoomAt = useCallback((scale: number, point: { x: number; y: number }, animated: boolean) => {
    const current = zoom.get();
    const target = Math.max(1, Math.min(MAX_ZOOM, scale));
    const limit = bounds(target);
    const ratio = target / current;
    const x = target <= 1 ? 0 : clamp(point.x - ratio * (point.x - panX.get()), limit.x);
    const y = target <= 1 ? 0 : clamp(point.y - ratio * (point.y - panY.get()), limit.y);
    if (animated && !reduced) {
      animate(zoom, target, glide);
      animate(panX, x, glide);
      animate(panY, y, glide);
    } else {
      zoom.set(target);
      panX.set(x);
      panY.set(y);
    }
  }, [bounds, panX, panY, reduced, zoom]);
  const settleZoom = useCallback((velocity = { x: 0, y: 0 }) => {
    const scale = zoom.get();
    if (scale < 1.02) {
      resetZoom(true);
      return;
    }
    const target = Math.min(MAX_ZOOM, scale);
    if (target !== scale) animate(zoom, target, settle);
    const limit = bounds(target);
    const axis = (value: MotionValue<number>, max: number, speed: number) => {
      if (reduced) value.set(clamp(value.get(), max));
      else if (Math.abs(value.get()) > max) animate(value, clamp(value.get(), max), { ...settle, velocity: speed });
      else animate(value, value.get(), { type: 'inertia', velocity: speed, min: -max, max, power: 0.35, timeConstant: 320, bounceStiffness: 320, bounceDamping: 34 });
    };
    axis(panX, limit.x, velocity.x * 1000);
    axis(panY, limit.y, velocity.y * 1000);
  }, [bounds, panX, panY, reduced, resetZoom, zoom]);

  const gesture = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    mode: 'idle' as 'idle' | 'pending' | 'swipe' | 'dismiss' | 'pan' | 'pinch',
    start: { x: 0, y: 0 },
    base: { x: 0, y: 0, track: 0 },
    slide: { x: 0, y: 0 },
    samples: [] as Array<{ x: number; y: number; t: number }>,
    pinch: { distance: 1, zoom: 1, point: { x: 0, y: 0 }, pan: { x: 0, y: 0 } },
    lastTap: null as { t: number; x: number; y: number } | null,
    tapTimer: 0,
    moved: false,
  });

  const beginSingle = (x: number, y: number) => {
    const g = gesture.current;
    g.start = { x, y };
    g.base = { x: panX.get(), y: panY.get(), track: trackX.get() };
    g.samples = [{ x, y, t: performance.now() }];
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (exiting.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if ((event.target as Element).closest('[data-viewer-control]')) return;
    const g = gesture.current;
    event.currentTarget.setPointerCapture(event.pointerId);
    g.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    for (const value of [trackX, zoom, panX, panY]) value.stop();
    if (g.pointers.size === 1) {
      g.mode = 'pending';
      g.moved = false;
      beginSingle(event.clientX, event.clientY);
    } else if (g.pointers.size === 2) {
      if (trackX.get()) animate(trackX, 0, settle);
      if (slideY.get()) returnToRest();
      const [a, b] = Array.from(g.pointers.values());
      g.mode = 'pinch';
      g.moved = true;
      g.pinch = {
        distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        zoom: zoom.get(),
        point: toStage((a.x + b.x) / 2, (a.y + b.y) / 2),
        pan: { x: panX.get(), y: panY.get() },
      };
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (exiting.current || !g.pointers.has(event.pointerId)) return;
    g.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (g.mode === 'pinch') {
      if (g.pointers.size < 2) return;
      const [a, b] = Array.from(g.pointers.values());
      const point = toStage((a.x + b.x) / 2, (a.y + b.y) / 2);
      let scale = g.pinch.zoom * (Math.hypot(b.x - a.x, b.y - a.y) / g.pinch.distance);
      if (scale < 1) scale = 1 - (1 - scale) * 0.4;
      if (scale > MAX_ZOOM) scale = MAX_ZOOM + (scale - MAX_ZOOM) * 0.3;
      const ratio = scale / g.pinch.zoom;
      zoom.set(scale);
      panX.set(point.x - ratio * (g.pinch.point.x - g.pinch.pan.x));
      panY.set(point.y - ratio * (g.pinch.point.y - g.pinch.pan.y));
      return;
    }
    const dx = event.clientX - g.start.x;
    const dy = event.clientY - g.start.y;
    const now = performance.now();
    g.samples.push({ x: event.clientX, y: event.clientY, t: now });
    while (g.samples.length > 2 && now - g.samples[0].t > 100) g.samples.shift();
    if (g.mode === 'pending') {
      if (Math.hypot(dx, dy) < (event.pointerType === 'mouse' ? 4 : 8)) return;
      g.moved = true;
      if (zoom.get() > 1.01) g.mode = 'pan';
      else if (Math.abs(dx) > Math.abs(dy)) g.mode = images.length > 1 ? 'swipe' : 'idle';
      else {
        g.mode = 'dismiss';
        g.start = { x: event.clientX, y: event.clientY };
        g.slide = { x: slideX.get(), y: slideY.get() };
        for (const value of [slideX, slideY, slideScale, shade]) value.stop();
        if (trackX.get()) animate(trackX, 0, settle);
      }
    }
    if (g.mode === 'pan') {
      const limit = bounds(zoom.get());
      panX.set(rubber(g.base.x + dx, limit.x));
      panY.set(rubber(g.base.y + dy, limit.y));
    } else if (g.mode === 'swipe') {
      const atEdge = (index === 0 && g.base.track + dx > 0) || (index === last && g.base.track + dx < 0);
      trackX.set(atEdge ? (g.base.track + dx) * 0.28 : g.base.track + dx);
    } else if (g.mode === 'dismiss') {
      const grab = toStage(g.start.x, g.start.y);
      const frame = dismissFrame(g.slide.x + event.clientX - g.start.x, g.slide.y + event.clientY - g.start.y, grab, sizeRef.current.h);
      slideX.set(frame.x);
      slideY.set(frame.y);
      slideScale.set(frame.scale);
      shade.set(frame.shade);
    }
  };

  const velocity = () => {
    const { samples } = gesture.current;
    const first = samples[0];
    const final = samples[samples.length - 1];
    const dt = final.t - first.t;
    return dt > 0 ? { x: (final.x - first.x) / dt, y: (final.y - first.y) / dt } : { x: 0, y: 0 };
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (exiting.current || !g.pointers.has(event.pointerId)) return;
    g.pointers.delete(event.pointerId);
    if (g.mode === 'pinch') {
      if (g.pointers.size === 1) {
        const [rest] = Array.from(g.pointers.values());
        g.mode = 'pan';
        beginSingle(rest.x, rest.y);
      } else if (!g.pointers.size) {
        g.mode = 'idle';
        settleZoom();
      }
      return;
    }
    if (g.pointers.size) return;
    const mode = g.mode;
    g.mode = 'idle';
    const speed = velocity();
    const { w } = sizeRef.current;
    if (mode !== 'swipe' && trackX.get()) animate(trackX, 0, settle);
    if (mode === 'pending') handleTap(event);
    else if (mode === 'pan') settleZoom(speed);
    else if (mode === 'swipe') {
      const target = swipeTarget(trackX.get(), speed.x, w);
      if (target) go(target, speed.x * 1000);
      else animate(trackX, 0, { ...settle, velocity: speed.x * 1000 });
    } else if (mode === 'dismiss') {
      const release = verticalRelease(event.clientY - g.start.y, speed.y);
      const carried = { x: speed.x * 1000, y: speed.y * 1000 };
      if (release === 'close') void leave(carried);
      else {
        if (release === 'info') setChrome(true);
        returnToRest(carried);
      }
    }
  };

  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    g.pointers.delete(event.pointerId);
    if (g.pointers.size) return;
    g.mode = 'idle';
    animate(trackX, 0, settle);
    returnToRest();
    settleZoom();
  };

  function handleTap(event: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    const now = performance.now();
    const point = { x: event.clientX, y: event.clientY };
    const onImage = isOnImage(activeImage.current, point);
    if (isDoubleTap(g.lastTap, { t: now, ...point })) {
      window.clearTimeout(g.tapTimer);
      g.lastTap = null;
      if (zoom.get() > 1.01) resetZoom(true);
      else zoomAt(DOUBLE_TAP_ZOOM, toStage(point.x, point.y), true);
      return;
    }
    if (event.pointerType === 'mouse' && !onImage) {
      requestClose();
      return;
    }
    g.lastTap = { t: now, ...point };
    window.clearTimeout(g.tapTimer);
    g.tapTimer = window.setTimeout(() => {
      g.lastTap = null;
      if (!onImage) requestClose();
      else if (event.pointerType !== 'mouse') setChrome(value => !value);
    }, TAP_DELAY_MS);
  }
  useEffect(() => () => window.clearTimeout(gesture.current.tapTimer), []);

  const wheelSwipe = useRef({ sum: 0, lockedUntil: 0 });
  useEffect(() => {
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (exiting.current) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? sizeRef.current.h : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      if (!event.ctrlKey && zoom.get() <= 1.01 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        const state = wheelSwipe.current;
        if (performance.now() < state.lockedUntil) return;
        state.sum += dx;
        if (Math.abs(state.sum) > 80) {
          go(state.sum > 0 ? 1 : -1);
          state.sum = 0;
          state.lockedUntil = performance.now() + 450;
        }
        return;
      }
      wheelSwipe.current.sum = 0;
      const factor = Math.exp(-dy * (event.ctrlKey ? 0.01 : 0.0022));
      zoomAt(zoom.get() * factor, toStage(event.clientX, event.clientY), false);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [go, stage, toStage, zoom, zoomAt]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (exiting.current || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'ArrowRight') go(1);
      else if (event.key === '+' || event.key === '=') zoomAt(zoom.get() * 1.6, { x: 0, y: 0 }, true);
      else if (event.key === '-') zoomAt(zoom.get() / 1.6, { x: 0, y: 0 }, true);
      else if (event.key === '0') resetZoom(true);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, resetZoom, zoom, zoomAt]);

  const caption = captions?.[index] || null;
  const step = size.w + GAP;
  const slides = [index - 1, index, index + 1].filter(i => i >= 0 && i <= last);
  const description = images.length > 1
    ? 'Deslize para os lados ou use as setas para trocar de imagem. Toque duas vezes, faça pinça ou use a roda do mouse para ampliar. Arraste para baixo ou toque fora da imagem para fechar.'
    : 'Toque duas vezes, faça pinça ou use a roda do mouse para ampliar. Arraste para baixo ou toque fora da imagem para fechar.';

  return (
    <Dialog.Root open onOpenChange={next => { if (!next) requestClose(); }}>
      <Dialog.Portal>
        <Dialog.Content
          ref={contentRef}
          data-image-viewer=""
          aria-describedby="image-viewer-description"
          onOpenAutoFocus={event => {
            event.preventDefault();
            contentRef.current?.focus();
          }}
          className={cn('fixed inset-0 z-[210] select-none text-white outline-none', closing && 'pointer-events-none')}
        >
          <Dialog.Title className="sr-only">Galeria de {title}</Dialog.Title>
          <Dialog.Description id="image-viewer-description" className="sr-only">{description}</Dialog.Description>
          <motion.div aria-hidden className="media-stage absolute inset-0" style={{ opacity: shade }} />
          <div
            ref={attachStage}
            className="absolute inset-0 touch-none overflow-hidden"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onContextMenu={event => { if (gesture.current.moved) event.preventDefault(); }}
          >
            <motion.div className="absolute inset-0" style={{ x: trackX }}>
              {slides.map(i => {
                const active = i === index;
                return (
                  <div key={i} className="absolute inset-0 flex items-center justify-center" style={{ transform: `translateX(${(i - index) * step}px)`, padding: size.pad }} aria-hidden={!active}>
                    {active ? (
                      <motion.div className="relative flex size-full items-center justify-center" style={{ x: slideX, y: slideY, scale: slideScale, opacity: slideOpacity }}>
                        <span aria-hidden className="absolute left-1/2 top-1/2 -z-10 size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/25 border-t-white/80 [animation:spin_0.9s_linear_infinite,ui-fade-in_0.2s_0.4s_both]" />
                        <motion.img
                          ref={activeImage}
                          src={images[i]}
                          alt={`Imagem ${i + 1} de ${images.length}: ${title}`}
                          draggable={false}
                          className={cn('max-h-full max-w-full object-contain', zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in')}
                          style={{ x: panX, y: panY, scale: zoom, clipPath }}
                        />
                      </motion.div>
                    ) : (
                      <motion.img src={images[i]} alt="" draggable={false} decoding="async" className="max-h-full max-w-full object-contain" style={{ opacity: shade }} />
                    )}
                  </div>
                );
              })}
            </motion.div>
          </div>

          <motion.div className="pointer-events-none absolute inset-0" style={{ opacity: chromeOpacity }}>
           <div className={cn('absolute inset-0 transition-[opacity,visibility] duration-200', !chrome && 'invisible opacity-0')}>
            <div className="flex items-center justify-between gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              {images.length > 1 ? (
                <p aria-live="polite" aria-atomic className="media-control rounded-full px-3 py-1.5 text-footnote font-medium tabular-nums">
                  {`${index + 1} / ${images.length}`}
                </p>
              ) : (
                <span />
              )}
              <Dialog.Close
                data-viewer-control=""
                aria-label="Fechar galeria"
                className="media-control pointer-events-auto grid size-11 place-items-center rounded-full transition-transform press:scale-90"
              >
                <X className="size-5" />
              </Dialog.Close>
            </div>
            {images.length > 1 && (
              <>
                <button type="button" data-viewer-control="" onClick={() => go(-1)} disabled={index === 0} aria-label="Imagem anterior" className="media-control hover-only-grid pointer-events-auto absolute left-3 top-1/2 size-11 -translate-y-1/2 place-items-center rounded-full transition-opacity disabled:opacity-0">
                  <ChevronLeft className="size-6" />
                </button>
                <button type="button" data-viewer-control="" onClick={() => go(1)} disabled={index === last} aria-label="Próxima imagem" className="media-control hover-only-grid pointer-events-auto absolute right-3 top-1/2 size-11 -translate-y-1/2 place-items-center rounded-full transition-opacity disabled:opacity-0">
                  <ChevronRight className="size-6" />
                </button>
              </>
            )}
            {(caption || action || images.length > 1) && (
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {(caption || action) && (
                  <div className="flex max-w-full items-center gap-2">
                    {caption && (onCaption ? (
                      <button type="button" data-viewer-control="" onClick={() => onCaption(index)} className="media-control pointer-events-auto min-h-11 min-w-0 truncate rounded-full px-4 text-footnote font-medium transition-transform press:scale-95">
                        {caption}
                      </button>
                    ) : (
                      <p className="media-control min-w-0 truncate rounded-full px-4 py-2.5 text-footnote font-medium">{caption}</p>
                    ))}
                    {action && (
                      <button type="button" data-viewer-control="" onClick={() => action.onSelect(index)} className="media-control pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-footnote font-semibold transition-transform press:scale-95 [&_svg]:size-4">
                        {action.icon}
                        {action.label}
                      </button>
                    )}
                  </div>
                )}
                {images.length > 1 && (
                  <div className="hidden max-w-full sm:flex">
                    <div data-viewer-control="" className="no-scrollbar pointer-events-auto flex max-w-full gap-1.5 overflow-x-auto rounded-[12px] p-1">
                      {images.map((url, i) => (
                        <button
                          key={`${url}-${i}`}
                          type="button"
                          onClick={() => go(i - index)}
                          aria-label={`Ver imagem ${i + 1}`}
                          aria-current={i === index || undefined}
                          className={cn('h-12 w-16 shrink-0 overflow-hidden rounded-[8px] transition-opacity', i === index ? 'media-thumb-active' : 'opacity-50 hover:opacity-100')}
                        >
                          <img src={url} alt="" loading="lazy" className="size-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
           </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function clamp(value: number, max: number) {
  return Math.max(-max, Math.min(max, value));
}

function rubber(value: number, max: number) {
  if (value > max) return max + (value - max) * 0.33;
  if (value < -max) return -max + (value + max) * 0.33;
  return value;
}

function isOnImage(image: HTMLImageElement | null, point: { x: number; y: number }) {
  if (!image) return false;
  const rect = image.getBoundingClientRect();
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
}
