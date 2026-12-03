'use client';

import { Star } from 'lucide-react';
import { ratingForScale, useRatingScale } from '@/hooks/use-rating-scale';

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
