'use client';

import { useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { ratingForScale, useRatingScale, type RatingScale } from '@/hooks/use-rating-scale';
import { ratingFromScale } from '@clube-do-jogo/domain';

function format(value: number) {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(value) ? 0 : 1, maximumFractionDigits: 2 });
}

function FiveStars({ value, compact = false }: { value: number; compact?: boolean }) {
  const rounded = Math.round(Math.max(0, Math.min(5, value)) * 2) / 2;
  return <span aria-hidden="true" className={`rating-stars inline-grid grid-cols-5 ${compact ? 'w-[4.6rem] gap-0.5' : 'w-44 gap-1.5'}`}>
    {Array.from({ length: 5 }, (_, index) => {
      const fill = Math.max(0, Math.min(100, (rounded - index) * 100));
      return <span key={index} className="relative block aspect-square min-w-0 text-label-4"><Star className="size-full" strokeWidth={1.8} /><span className="rating-star pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - fill}% 0 0)` }}><Star className="size-full fill-current" strokeWidth={1.8} /></span></span>;
    })}
  </span>;
}

export function RatingDisplay({ value, className = '' }: { value: number; className?: string }) {
  const [scale] = useRatingScale();
  const shown = ratingForScale(value, scale);
  return <span className={`inline-flex min-w-0 items-center gap-1 whitespace-nowrap ${className}`} aria-label={`Nota ${format(shown)} de ${scale}`}>
    {scale === 10 ? <Star aria-hidden="true" className="rating-star size-[1em] shrink-0 fill-current" /> : <FiveStars value={shown} compact />}
    <strong className="tabular font-semibold">{format(shown)}</strong>
  </span>;
}

export function RatingSlider({ value, onCommit, disabled = false, label }: {
  value: number;
  onCommit: (value: number) => void;
  disabled?: boolean;
  label: string;
}) {
  const [scale] = useRatingScale();
  // Keyed on the scale only: remounting on every value change would drop keyboard focus.
  return <RatingSliderControl key={scale} value={value} scale={scale} onCommit={onCommit} disabled={disabled} label={label} />;
}

// Arrow keys change the draft immediately; the value is saved once the member pauses (or leaves).
const KEYBOARD_COMMIT_DELAY_MS = 700;

function RatingSliderControl({ value, scale, onCommit, disabled, label }: {
  value: number;
  scale: RatingScale;
  onCommit: (value: number) => void;
  disabled: boolean;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  const [hover, setHover] = useState<number | null>(null);
  const [interacting, setInteracting] = useState(false);
  const lastCommitted = useRef(value);
  const keyboardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [syncedValue, setSyncedValue] = useState(value);
  // A new value from outside (saved elsewhere, rolled back) replaces the draft unless the
  // member is in the middle of changing it.
  if (value !== syncedValue && !interacting) {
    setSyncedValue(value);
    setDraft(value);
  }
  useEffect(() => {
    lastCommitted.current = value;
  }, [value]);
  useEffect(() => () => {
    if (keyboardTimer.current) clearTimeout(keyboardTimer.current);
  }, []);
  const preview = hover ?? draft;
  const shown = ratingForScale(preview, scale);
  const max = scale;
  const displayStep = 0.5;

  function pointerValue(event: React.PointerEvent<HTMLInputElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = ((event.clientX - rect.left) / rect.width) * max;
    return ratingFromScale(Math.max(0, Math.min(max, Math.round(raw / displayStep) * displayStep)), scale);
  }

  function commit(next: number) {
    if (keyboardTimer.current) clearTimeout(keyboardTimer.current);
    keyboardTimer.current = null;
    setInteracting(false);
    if (disabled || next === lastCommitted.current) return;
    lastCommitted.current = next;
    onCommit(next);
  }

  function scheduleKeyboardCommit(next: number) {
    setInteracting(true);
    if (keyboardTimer.current) clearTimeout(keyboardTimer.current);
    keyboardTimer.current = setTimeout(() => commit(next), KEYBOARD_COMMIT_DELAY_MS);
  }

  const input = <input
    type="range"
    min="0"
    max={max}
    step={displayStep}
    value={shown}
    disabled={disabled}
    aria-label={label}
    aria-valuetext={`${format(shown)} de ${scale}`}
    onChange={event => setDraft(ratingFromScale(Number(event.target.value), scale))}
    onPointerDown={event => { const next = pointerValue(event); event.currentTarget.setPointerCapture(event.pointerId); setInteracting(true); setHover(null); setDraft(next); }}
    onPointerMove={event => { if (disabled) return; const next = pointerValue(event); if (event.buttons === 1) setDraft(next); else setHover(next); }}
    onPointerUp={event => { const next = pointerValue(event); setDraft(next); setHover(null); commit(next); }}
    onPointerCancel={() => { setHover(null); setInteracting(false); }}
    onPointerLeave={() => setHover(null)}
    onBlur={event => { setHover(null); commit(ratingFromScale(Number(event.currentTarget.value), scale)); }}
    onKeyUp={event => scheduleKeyboardCommit(ratingFromScale(Number(event.currentTarget.value), scale))}
  />;

  if (scale === 5) return <div className="rating-control mx-auto flex w-full max-w-[15rem] items-center gap-3"><div className="relative w-44 shrink-0 py-1"><FiveStars value={shown} /><span className="rating-hit-area absolute inset-0 [&>input]:size-full [&>input]:cursor-ew-resize [&>input]:opacity-0">{input}</span></div><output className="tabular w-9 shrink-0 text-right text-headline text-label">{format(shown)}</output></div>;

  const percentage = `${shown * 10}%`;
  return <div className="rating-control rating-control-ten min-w-0 flex-1">
    <div className="mb-2 flex items-end justify-between gap-3"><span className="text-caption text-label-3">0</span><output className="tabular inline-flex items-center gap-1 rounded-full bg-fill-3 px-3 py-0.5 text-headline text-label"><Star aria-hidden="true" className="rating-star size-[0.9em] fill-current" />{format(shown)}</output><span className="text-caption text-label-3">10</span></div>
    <div className="rating-range-wrap relative h-8" style={{ '--rating-progress': percentage } as React.CSSProperties}>{input}<div aria-hidden="true" className="rating-ticks pointer-events-none absolute inset-x-1 bottom-0 flex justify-between">{Array.from({ length: 11 }, (_, index) => <i key={index} className="block size-1 rounded-full bg-current" />)}</div></div>
  </div>;
}
