'use client';

/**
 * Full-screen image viewer (game gallery, mugshots, note images), the way photo apps do it:
 * - opens from the tapped thumbnail and returns to it (or fades, when the thumbnail is off screen);
 * - swipe sideways between images, following the finger, with momentum and resistance at the ends;
 * - pinch, double-tap, mouse wheel / trackpad pinch and double-click zoom where you point; drag pans when zoomed,
 *   with inertia;
 * - swipe down to dismiss (the backdrop fades with the distance); a tap outside the image closes; a tap on the
 *   image hides or shows the controls;
 * - arrows, +/−/0 and Esc on a keyboard; the phone's Back closes it (hooks/use-back-dismiss.ts).
 * Moving between images replaces the URL entry (`setParam`), so Back closes the viewer instead of replaying images.
 * Reduced motion: fades only, no flight or slide animation.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useBackDismiss } from '@/hooks/use-back-dismiss';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

type Props = {
  title: string;
  images: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
};

/** Space between slides while swiping. */
const GAP = 24;
const MAX_ZOOM = 4;
/** Margin around the image from 640 px up (room for the arrows and the thumbnail strip). */
const FRAME_MARGIN = 72;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 280;
const fly = { type: 'spring', visualDuration: 0.34, bounce: 0.08 } as const;
const settle = { type: 'spring', visualDuration: 0.3, bounce: 0 } as const;

export function ImageViewer(props: Props) {
  // Stays mounted after `open` turns false, while the image flies back to its thumbnail. Each opening is a new
  // session (a tap during the closing flight starts a fresh viewer instead of reviving the closing one).
  const [session, setSession] = useState<number | null>(props.open ? 1 : null);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession(current => (current ?? 0) + 1);
  }
  if (session === null || !props.images.length) return null;
  return <Viewer key={session} {...props} onExited={() => setSession(current => (current === session ? null : current))} />;
}

type Geometry = { x: number; y: number; scale: number; clipX: number; clipY: number; radius: number; fade: boolean };
const AT_REST: Geometry = { x: 0, y: 0, scale: 1, clipX: 0, clipY: 0, radius: 0, fade: false };

function Viewer({ title, images, open, onOpenChange, activeIndex, onActiveIndexChange, onExited }: Props & { onExited: () => void }) {
  const last = images.length - 1;
  const clampIndex = (value: number) => Math.max(0, Math.min(last, value));
  const [index, setIndex] = useState(() => clampIndex(activeIndex));
  const [chrome, setChrome] = useState(true);
  const [size, setSize] = useState({ w: 0, h: 0, pad: 0 });
  const reduced = useMemo(() => prefersReducedMotion(), []);

  // The stage is a state, not only a ref: Radix mounts the portal after the first commit.
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const attachStage = useCallback((node: HTMLDivElement | null) => {
    stageRef.current = node;
    setStage(node);
  }, []);
  const contentRef = useRef<HTMLDivElement>(null);
  const activeImage = useRef<HTMLImageElement | null>(null);
  const sizeRef = useRef(size);
  /** The current index for handlers, set together with the state. */
  const indexRef = useRef(index);

  // Motion: the slide track (swipe), the drag-to-dismiss offset, zoom and pan of the shown image, and `flight`
  // (0 = at the thumbnail, 1 = full screen) for opening and closing.
  const trackX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const zoom = useMotionValue(1);
  const panX = useMotionValue(0);
  const panY = useMotionValue(0);
  const flight = useMotionValue(0);
  const from = useRef<Geometry>(AT_REST);
  const [zoomed, setZoomed] = useState(false);
  useMotionValueEvent(zoom, 'change', value => setZoomed(value > 1.01));

  const dismissProgress = useTransform(() => Math.min(1, Math.abs(dragY.get()) / Math.max(1, sizeRef.current.h * 0.45)));
  const backdrop = useTransform(() => flight.get() * (1 - dismissProgress.get() * 0.85));
  const slideX = useTransform(() => from.current.x * (1 - flight.get()));
  const slideY = useTransform(() => from.current.y * (1 - flight.get()) + dragY.get());
  const slideScale = useTransform(() => {
    const f = flight.get();
    return (from.current.scale + (1 - from.current.scale) * f) * (1 - dismissProgress.get() * 0.25);
  });
  const slideOpacity = useTransform(() => (from.current.fade ? flight.get() : 1));
  const clipPath = useTransform(() => {
    const t = 1 - flight.get();
    const g = from.current;
    if (t <= 0.001 || (!g.clipX && !g.clipY && !g.radius)) return 'none';
    return `inset(${g.clipY * t}px ${g.clipX * t}px round ${(g.radius / g.scale) * t}px)`;
  });

  // ── Size ──
  useLayoutEffect(() => {
    if (!stage) return;
    const measure = () => {
      // Phones: edge to edge, the controls float over the image. Wider: a margin keeps it clear of them.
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

  // ── Open and close ──
  const closing = !open;
  const exiting = useRef(false);
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (!stage || opened.current) return;
    opened.current = true;
    from.current = reduced ? { ...AT_REST, fade: true } : geometryFor(images[indexRef.current], sizeRef.current);
    flight.set(0);
    animate(flight, 1, reduced ? { duration: 0.16 } : fly);
    // Opening only: the viewer mounts once per open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);
  useEffect(() => {
    if (!closing || exiting.current) return;
    exiting.current = true;
    revealThumbnail(images[indexRef.current]);
    const target = reduced ? { ...AT_REST, fade: true } : geometryFor(images[indexRef.current], sizeRef.current, zoom.get() > 1.01);
    // Start the return from where the image is now (a drag down already moved it).
    from.current = target;
    trackX.stop();
    animate(trackX, 0, settle);
    animate(zoom, 1, settle);
    animate(panX, 0, settle);
    animate(panY, 0, settle);
    animate(dragY, 0, reduced ? { duration: 0.14 } : fly);
    animate(flight, 0, reduced ? { duration: 0.14 } : { ...fly, bounce: 0 }).then(onExited);
  }, [closing, dragY, flight, images, onExited, panX, panY, reduced, trackX, zoom]);

  const requestClose = useCallback(() => {
    if (!exiting.current) onOpenChange(false);
  }, [onOpenChange]);
  useBackDismiss(open, requestClose);

  // ── Index ──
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

  // Follow the URL when it changes from outside (Back to an entry with another image, a deep link).
  const reported = useRef(index);
  useEffect(() => {
    const next = clampIndex(activeIndex);
    // Closing drops `image` from the URL: the closing flight keeps the image it had.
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

  /** Shows image `index + direction` now, keeping what is on screen in place (the track shifts by one slide). */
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

  /** Moves to the next/previous image: it becomes current at once (counter, URL) and slides into place. */
  const go = useCallback((direction: number, velocity = 0) => {
    const next = indexRef.current + direction;
    if (next >= 0 && next <= last) commit(direction);
    if (reduced) trackX.set(0);
    else animate(trackX, 0, { ...settle, velocity });
  }, [commit, last, reduced, trackX]);

  // Neighbours further away load ahead (the adjacent ones are rendered).
  useEffect(() => {
    for (const offset of [-2, 2]) {
      const url = images[index + offset];
      if (url) new Image().src = url;
    }
  }, [images, index]);

  // ── Zoom helpers (points are relative to the stage centre) ──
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
  /** Zoom to `scale` keeping the image point under `point` where it is. */
  const zoomAt = useCallback((scale: number, point: { x: number; y: number }, animated: boolean) => {
    const current = zoom.get();
    const target = Math.max(1, Math.min(MAX_ZOOM, scale));
    const limit = bounds(target);
    const ratio = target / current;
    const x = target <= 1 ? 0 : clamp(point.x - ratio * (point.x - panX.get()), limit.x);
    const y = target <= 1 ? 0 : clamp(point.y - ratio * (point.y - panY.get()), limit.y);
    if (animated && !reduced) {
      animate(zoom, target, settle);
      animate(panX, x, settle);
      animate(panY, y, settle);
    } else {
      zoom.set(target);
      panX.set(x);
      panY.set(y);
    }
  }, [bounds, panX, panY, reduced, zoom]);
  /** After a pinch or pan: back inside the zoom range and the image edges. */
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

  // ── Gestures ──
  const gesture = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    mode: 'idle' as 'idle' | 'pending' | 'swipe' | 'dismiss' | 'pan' | 'pinch',
    start: { x: 0, y: 0 },
    base: { x: 0, y: 0, track: 0 },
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
    if (closing || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if ((event.target as Element).closest('[data-viewer-control]')) return;
    const g = gesture.current;
    event.currentTarget.setPointerCapture(event.pointerId);
    g.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    for (const value of [trackX, dragY, zoom, panX, panY]) value.stop();
    if (g.pointers.size === 1) {
      g.mode = 'pending';
      g.moved = false;
      beginSingle(event.clientX, event.clientY);
    } else if (g.pointers.size === 2) {
      // A second finger: pinch, and whatever the first one started springs back.
      if (trackX.get()) animate(trackX, 0, settle);
      if (dragY.get()) animate(dragY, 0, settle);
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
    if (!g.pointers.has(event.pointerId)) return;
    g.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (g.mode === 'pinch') {
      if (g.pointers.size < 2) return;
      const [a, b] = Array.from(g.pointers.values());
      const point = toStage((a.x + b.x) / 2, (a.y + b.y) / 2);
      let scale = g.pinch.zoom * (Math.hypot(b.x - a.x, b.y - a.y) / g.pinch.distance);
      // Past the limits the pinch still gives a little, then springs back on release.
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
      else g.mode = 'dismiss';
    }
    if (g.mode === 'pan') {
      const limit = bounds(zoom.get());
      panX.set(rubber(g.base.x + dx, limit.x));
      panY.set(rubber(g.base.y + dy, limit.y));
    } else if (g.mode === 'swipe') {
      const atEdge = (index === 0 && g.base.track + dx > 0) || (index === last && g.base.track + dx < 0);
      trackX.set(atEdge ? (g.base.track + dx) * 0.28 : g.base.track + dx);
    } else if (g.mode === 'dismiss') {
      dragY.set(dy > 0 ? dy : dy * 0.3);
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
    if (!g.pointers.has(event.pointerId)) return;
    g.pointers.delete(event.pointerId);
    if (g.mode === 'pinch') {
      if (g.pointers.size === 1) {
        // One finger stays: it pans from here.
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
    // A slide still settling when this touch began finishes its way.
    if (mode !== 'swipe' && trackX.get()) animate(trackX, 0, settle);
    if (mode === 'pending') handleTap(event);
    else if (mode === 'pan') settleZoom(speed);
    else if (mode === 'swipe') {
      const offset = trackX.get();
      if ((offset < -w * 0.2 || speed.x < -0.35) && speed.x < 0.2) go(1, speed.x * 1000);
      else if ((offset > w * 0.2 || speed.x > 0.35) && speed.x > -0.2) go(-1, speed.x * 1000);
      else animate(trackX, 0, { ...settle, velocity: speed.x * 1000 });
    } else if (mode === 'dismiss') {
      if ((dragY.get() > 90 && speed.y > -0.1) || speed.y > 0.5) requestClose();
      else animate(dragY, 0, { ...settle, velocity: speed.y * 1000 });
    }
  };

  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    g.pointers.delete(event.pointerId);
    if (g.pointers.size) return;
    g.mode = 'idle';
    animate(trackX, 0, settle);
    animate(dragY, 0, settle);
    settleZoom();
  };

  function handleTap(event: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    const now = performance.now();
    const point = { x: event.clientX, y: event.clientY };
    const onImage = isOnImage(activeImage.current, point);
    const previous = g.lastTap;
    if (previous && now - previous.t < DOUBLE_TAP_MS && Math.hypot(point.x - previous.x, point.y - previous.y) < 40) {
      window.clearTimeout(g.tapTimer);
      g.lastTap = null;
      if (zoom.get() > 1.01) resetZoom(true);
      else zoomAt(DOUBLE_TAP_ZOOM, toStage(point.x, point.y), true);
      return;
    }
    // A click outside the image closes at once with a mouse; on touch it waits to rule out a double tap.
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
    }, DOUBLE_TAP_MS);
  }
  useEffect(() => () => window.clearTimeout(gesture.current.tapTimer), []);

  // Wheel and trackpad: zoom where the pointer is (a trackpad pinch arrives as a wheel with ctrlKey); a sideways
  // two-finger swipe moves between images when not zoomed.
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

  // Keyboard: arrows move, + − 0 zoom (Esc is Radix's).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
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
          <motion.div aria-hidden className="media-stage absolute inset-0" style={{ opacity: backdrop }} />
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
                        {/* Behind the image: seen only while it loads (after a beat, so cached images never flash it). */}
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
                      <img src={images[i]} alt="" draggable={false} decoding="async" className="max-h-full max-w-full object-contain" />
                    )}
                  </div>
                );
              })}
            </motion.div>
          </div>

          <motion.div className="pointer-events-none absolute inset-0" style={{ opacity: backdrop }}>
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
                <div className="absolute inset-x-0 bottom-0 hidden justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex">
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
              </>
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

/** Past an edge the image follows the finger at a third of the distance. */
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

/** The thumbnail on the page that shows `url` (inside a button, mostly visible), for the open/close flight. */
function findThumbnail(url: string): HTMLImageElement | null {
  let best: { image: HTMLImageElement; score: number } | null = null;
  for (const image of Array.from(document.images)) {
    if (image.closest('[data-image-viewer]')) continue;
    if (image.getAttribute('src') !== url && image.currentSrc !== url && image.src !== url) continue;
    const rect = image.getBoundingClientRect();
    const visible = visibleArea(image, rect);
    if (rect.width < 8 || visible < 0.6) continue;
    const score = visible + (image.closest('button, a, [role="button"]') ? 1 : 0);
    if (!best || score > best.score) best = { image, score };
  }
  return best?.image ?? null;
}

/** Share of `rect` not clipped by the viewport or by scrolling ancestors (a carousel). */
function visibleArea(element: Element, rect: DOMRect) {
  let left = Math.max(rect.left, 0);
  let top = Math.max(rect.top, 0);
  let right = Math.min(rect.right, window.innerWidth);
  let bottom = Math.min(rect.bottom, window.innerHeight);
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const clip = node.getBoundingClientRect();
    left = Math.max(left, clip.left);
    top = Math.max(top, clip.top);
    right = Math.min(right, clip.right);
    bottom = Math.min(bottom, clip.bottom);
  }
  const area = Math.max(0, right - left) * Math.max(0, bottom - top);
  return area / Math.max(1, rect.width * rect.height);
}

/** Before closing on another image than the one opened: scroll its thumbnail into view inside its carousel. */
function revealThumbnail(url: string) {
  const image = Array.from(document.images).find(item => !item.closest('[data-image-viewer]') && item.getAttribute('src') === url && item.closest('button'));
  if (!image) return;
  for (let node = image.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (!/(auto|scroll)/.test(style.overflowX) || node.scrollWidth <= node.clientWidth) continue;
    const box = node.getBoundingClientRect();
    const rect = image.getBoundingClientRect();
    if (rect.left < box.left || rect.right > box.right) node.scrollLeft += rect.left - box.left - (box.width - rect.width) / 2;
    return;
  }
}

/**
 * Where the shown image starts (opening) or ends (closing): over its thumbnail, cropped like it (cover), with its
 * corners. Without a visible thumbnail it fades and shrinks a little in place.
 */
function geometryFor(url: string, stage: { w: number; h: number; pad: number }, zoomed = false): Geometry {
  const fallback: Geometry = { ...AT_REST, scale: 0.92, fade: true };
  const thumb = zoomed ? null : findThumbnail(url);
  if (!thumb || !thumb.naturalWidth || !stage.w) return fallback;
  const rect = thumb.getBoundingClientRect();
  const k = Math.min(1, (stage.w - 2 * stage.pad) / thumb.naturalWidth, (stage.h - 2 * stage.pad) / thumb.naturalHeight);
  const width = thumb.naturalWidth * k;
  const height = thumb.naturalHeight * k;
  const scale = Math.max(rect.width / width, rect.height / height);
  const frame = thumb.closest('button') ?? thumb;
  const radius = parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0;
  return {
    x: rect.left + rect.width / 2 - window.innerWidth / 2,
    y: rect.top + rect.height / 2 - window.innerHeight / 2,
    scale,
    clipX: Math.max(0, (width - rect.width / scale) / 2),
    clipY: Math.max(0, (height - rect.height / scale) / 2),
    radius,
    fade: false,
  };
}
