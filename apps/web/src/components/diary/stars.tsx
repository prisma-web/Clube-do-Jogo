"use client";

import { useRef } from "react";
import { Heart, Star, X } from "lucide-react";
import { LOG_RATING_MAX, formatStarsNumber, starParts } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

const sizes = { sm: "size-3.5", md: "size-[1.125rem]", lg: "size-7" } as const;

/**
 * The ♥ color: the system pink pulled 30% toward the label ink, so the mark keeps at least 3:1 against
 * the card in the light themes too (plain pink is 2:1 on Retro Tech's paper).
 */
export const heartColor = "text-[color-mix(in_srgb,var(--pink)_70%,var(--label))]";

function StarGlyph({ fill, outlined, className }: { fill: "full" | "half" | "empty"; outlined?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-block shrink-0", className)}>
      {outlined ? (
        // Input: the empty star is the control's shape, so it is drawn in secondary ink (≥ 3:1 in every theme).
        <Star aria-hidden className={cn("size-full text-label-2", fill === "full" && "invisible")} strokeWidth={1.5} />
      ) : (
        <Star aria-hidden className="size-full fill-current text-fill" strokeWidth={0} />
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

/** "3,5 de 5 estrelas" */
export function starsLabel(rating: number | null | undefined): string {
  return rating ? `${formatStarsNumber(rating)} de 5 estrelas` : "Sem nota";
}

/**
 * A half-star rating, read-only. `compact` draws only the earned stars (diary lines, poster captions);
 * otherwise the five positions are always drawn, so the width never changes.
 */
export function Stars({
  rating,
  size = "md",
  compact,
  className,
}: {
  /** Half stars, 1–10 (`game_logs.rating`). */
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

/** The ♥ of a liked log (read-only mark). */
export function LikedMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Curtiu" className={cn("inline-flex", heartColor, className)}>
      <Heart aria-hidden className="size-3.5 fill-current" strokeWidth={0} />
    </span>
  );
}

/**
 * Half-star input. Each star is a 44 pt target: the left half gives the half star, the right half the
 * full one, and dragging across changes the value. It is one slider for assistive tech and the
 * keyboard (←/→ change half a star, Home/End jump, Backspace clears); "Limpar" clears by touch.
 * `compact` (a row of criteria): smaller stars on 40 × 44 targets and a "×" instead of "Limpar".
 */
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
        className="flex h-11 shrink-0 cursor-pointer touch-pan-y select-none items-center rounded-control outline-none focus-visible:shadow-[0_0_0_2px_var(--accent)]"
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
