"use client";

import { useLayoutEffect, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { Star, X } from "lucide-react";
import {
  LOG_RATING_MAX,
  formatAverageRating,
  formatRating,
  pickStarsForm,
  ratingFromScale,
  spokenRating,
  starParts,
  type RatingScale,
  type StarsForm,
} from "@clube-do-jogo/domain";
import { useRatingScale } from "@/hooks/use-rating-scale";
import { cn } from "@/lib/utils";

const sizes = { sm: "size-3.5", md: "size-[1.125rem]" } as const;

function StarGlyph({ fill, outlined, className }: { fill: "full" | "half" | "empty"; outlined?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-block shrink-0", className)}>
      {outlined ? (
        <Star aria-hidden className={cn("size-full text-label-2", fill === "full" && "invisible")} strokeWidth={1.5} />
      ) : fill === "full" ? null : (
        <Star aria-hidden className="size-full fill-current text-label-4" strokeWidth={0} />
      )}
      {fill !== "empty" && (
        <Star
          aria-hidden
          className="rating-star absolute inset-0 size-full fill-current"
          strokeWidth={0}
          style={fill === "half" ? { clipPath: "inset(0 50% 0 0)" } : undefined}
        />
      )}
    </span>
  );
}

function ShortStars({ rating, scale, size, className }: { rating: number; scale: RatingScale; size: keyof typeof sizes; className?: string }) {
  return (
    <span className={cn("tabular inline-flex items-center gap-1 font-semibold text-label", size === "sm" ? "text-footnote" : "text-body", className)}>
      <StarGlyph fill="full" className={sizes[size]} />
      {formatRating(rating, scale)}
    </span>
  );
}

function LongStars({ rating, size, className, ref }: { rating: number; size: keyof typeof sizes; className?: string; ref?: Ref<HTMLSpanElement> }) {
  const { full, half } = starParts(Math.max(1, Math.round(rating)));
  return (
    <span ref={ref} className={cn("inline-flex shrink-0 items-center gap-px", className)}>
      {Array.from({ length: full }).map((_, index) => (
        <StarGlyph key={index} fill="full" className={sizes[size]} />
      ))}
      {half && <StarGlyph fill="half" className={sizes[size]} />}
    </span>
  );
}

function FittedStars({ rating, scale, size, label, className }: { rating: number; scale: RatingScale; size: keyof typeof sizes; label: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const drawn = useRef<HTMLSpanElement>(null);
  const [form, setForm] = useState<StarsForm>("long");
  useLayoutEffect(() => {
    const outer = box.current;
    const inner = drawn.current;
    if (!outer || !inner) return;
    const widths = new Map<Element, number>();
    let shown: StarsForm = "long";
    const resize = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) widths.set(target, contentRect.width);
      const next = pickStarsForm(widths.get(outer) ?? 0, widths.get(inner) ?? 0);
      if (next === shown) return;
      shown = next;
      flushSync(() => setForm(next));
    });
    resize.observe(outer);
    resize.observe(inner);
    return () => resize.disconnect();
  }, []);
  return (
    <span
      ref={box}
      role="img"
      aria-label={label}
      className={cn("inline-grid min-w-0 max-w-full shrink grid-cols-[minmax(0,1fr)] items-center justify-items-start overflow-hidden", className)}
    >
      <LongStars ref={drawn} rating={rating} size={size} className={cn("col-start-1 row-start-1", form === "short" && "invisible")} />
      <ShortStars rating={rating} scale={scale} size={size} className={cn("col-start-1 row-start-1", form === "long" && "invisible")} />
    </span>
  );
}

export function Stars({
  rating,
  size = "md",
  form = "auto",
  className,
}: {
  rating: number | null | undefined;
  size?: keyof typeof sizes;
  form?: "auto" | StarsForm;
  className?: string;
}) {
  const [scale] = useRatingScale();
  if (!rating) return null;
  const label = spokenRating(rating, scale);
  if (scale === 10 || form === "short")
    return (
      <span role="img" aria-label={label} className={cn("inline-flex shrink-0 items-center", className)}>
        <ShortStars rating={rating} scale={scale} size={size} />
      </span>
    );
  if (form === "long")
    return (
      <span role="img" aria-label={label} className={cn("inline-flex shrink-0 items-center", className)}>
        <LongStars rating={rating} size={size} />
      </span>
    );
  return <FittedStars rating={rating} scale={scale} size={size} label={label} className={className} />;
}

export function AverageRating({ value }: { value: number }) {
  const [scale] = useRatingScale();
  const shown = formatAverageRating(value, scale);
  return (
    <span role="img" aria-label={`Nota média ${shown} de ${scale}`} className="tabular inline-flex items-center gap-1 font-semibold">
      <Star aria-hidden className="rating-star size-[1em] shrink-0 fill-current" />
      {shown}
    </span>
  );
}

export function RatingInput({
  value,
  onChange,
  label,
  compact,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  compact?: boolean;
}) {
  const [scale] = useRatingScale();
  const track = useRef<HTMLDivElement>(null);
  const { full, half } = starParts(value);
  const numbers = scale === 10;

  const fromPointer = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = (clientX - box.left) / box.width;
    onChange(Math.min(LOG_RATING_MAX, Math.max(1, Math.ceil(ratio * LOG_RATING_MAX))));
  };

  return (
    <div className={cn("flex min-w-0 items-center gap-1", numbers && "w-full")}>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={scale}
        aria-valuenow={(value || 0) / ratingFromScale(1, scale)}
        aria-valuetext={value ? spokenRating(value, scale) : "Sem nota"}
        className={cn(
          "flex h-11 cursor-pointer touch-pan-y select-none items-center rounded-control outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]",
          numbers ? cn("min-w-0 flex-1", compact ? "max-w-64" : "max-w-96") : "shrink-0",
        )}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          fromPointer(event.clientX);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) fromPointer(event.clientX);
        }}
        onKeyDown={(event) => {
          const current = value || 0;
          const next =
            event.key === "ArrowRight" || event.key === "ArrowUp"
              ? current + 1
              : event.key === "ArrowLeft" || event.key === "ArrowDown"
                ? current - 1
                : event.key === "Home" || event.key === "Backspace" || event.key === "Delete"
                  ? 0
                  : event.key === "End"
                    ? LOG_RATING_MAX
                    : null;
          if (next === null) return;
          event.preventDefault();
          onChange(next <= 0 ? null : Math.min(LOG_RATING_MAX, next));
        }}
      >
        {numbers
          ? Array.from({ length: LOG_RATING_MAX }).map((_, index) => {
              const option = index + 1;
              return (
                <span key={option} className="grid h-full flex-1 place-items-center">
                  <span
                    className={cn(
                      "tabular grid place-items-center rounded-full transition-colors duration-100",
                      compact ? "h-7 w-full text-footnote" : "size-8 text-body",
                      option === value ? "ui-button-filled font-semibold" : value && option < value ? "font-semibold text-accent-text" : "text-label-2",
                    )}
                  >
                    {option}
                  </span>
                </span>
              );
            })
          : Array.from({ length: 5 }).map((_, index) => (
              <span key={index} className={cn("grid place-items-center", compact ? "h-11 w-9" : "size-11")}>
                <StarGlyph outlined fill={index < full ? "full" : index === full && half ? "half" : "empty"} className={compact ? "size-6" : "size-8"} />
              </span>
            ))}
      </div>
      <button
        type="button"
        aria-label={`Limpar ${label}`}
        onClick={() => onChange(null)}
        disabled={!value}
        className="hit ml-auto grid size-8 shrink-0 place-items-center rounded-full text-label-3 transition-colors hover:bg-fill-4 hover:text-label disabled:invisible"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
