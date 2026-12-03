"use client";

import { useRef } from "react";
import { Heart, Star, X } from "lucide-react";
import { LOG_RATING_MAX, formatStarsNumber, starParts } from "@clube-do-jogo/domain";
import { heartColor } from "@/components/ui/like";
import { cn } from "@/lib/utils";

const sizes = { sm: "size-3.5", md: "size-[1.125rem]", lg: "size-7" } as const;

export { heartColor };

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
          className="absolute inset-0 size-full fill-current text-accent-text"
          strokeWidth={0}
          style={fill === "half" ? { clipPath: "inset(0 50% 0 0)" } : undefined}
        />
      )}
    </span>
  );
}

export function starsLabel(rating: number | null | undefined): string {
  return rating ? `${formatStarsNumber(rating)} de 5 estrelas` : "Sem nota";
}

export function Stars({
  rating,
  size = "md",
  compact,
  className,
}: {
  rating: number | null | undefined;
  size?: keyof typeof sizes;
  compact?: boolean;
  className?: string;
}) {
  const { full, half, empty } = starParts(rating);
  if (compact && !rating) return null;
  return (
    <span role="img" aria-label={starsLabel(rating)} className={cn("inline-flex items-center gap-px", className)}>
      {Array.from({ length: full }).map((_, index) => (
        <StarGlyph key={`f${index}`} fill="full" className={sizes[size]} />
      ))}
      {half && <StarGlyph fill="half" className={sizes[size]} />}
      {!compact && Array.from({ length: empty }).map((_, index) => <StarGlyph key={`e${index}`} fill="empty" className={sizes[size]} />)}
    </span>
  );
}

export function LikedMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Curtiu" className={cn("inline-flex", heartColor, className)}>
      <Heart aria-hidden className="size-3.5 fill-current" strokeWidth={0} />
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
  label = "Nota",
  compact,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  label?: string;
  compact?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const { full, half } = starParts(value);

  const fromPointer = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = (clientX - box.left) / box.width;
    onChange(Math.min(LOG_RATING_MAX, Math.max(1, Math.ceil(ratio * LOG_RATING_MAX))));
  };

  return (
    <div className={cn("flex min-w-0 items-center", compact ? "gap-1" : "gap-2")}>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={(value || 0) / 2}
        aria-valuetext={starsLabel(value)}
        className="flex h-11 shrink-0 cursor-pointer touch-pan-y select-none items-center rounded-control outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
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
        {Array.from({ length: 5 }).map((_, index) => (
          <span key={index} className={cn("grid place-items-center", compact ? "h-11 w-10" : "size-11")}>
            <StarGlyph
              outlined
              fill={index < full ? "full" : index === full && half ? "half" : "empty"}
              className={compact ? "size-6" : "size-8"}
            />
          </span>
        ))}
      </div>
      {compact ? (
        <button
          type="button"
          aria-label={`Limpar ${label}`}
          onClick={() => onChange(null)}
          disabled={!value}
          className="hit grid size-8 shrink-0 place-items-center rounded-full text-label-3 transition-colors hover:bg-fill-4 hover:text-label disabled:invisible"
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onChange(null)}
          disabled={!value}
          className="hit ml-auto h-8 shrink-0 rounded-button px-3 text-subhead text-accent-text transition-colors hover:bg-fill-4 disabled:invisible"
        >
          Limpar
        </button>
      )}
    </div>
  );
}
