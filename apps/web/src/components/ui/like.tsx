"use client";

import { forwardRef, useState } from "react";
import { motion } from "motion/react";
import { Heart } from "lucide-react";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * The ♥ color: the system pink pulled 30% toward the label ink, so the mark keeps at least 3:1 against the card in
 * the light themes too (plain pink is 2:1 on Retro Tech's paper). Every heart that shows "liked" or "favorite" uses it.
 */
export const heartColor = "text-[color-mix(in_srgb,var(--pink)_70%,var(--label))]";

/**
 * The reward of a ♥: the heart pops (squeezes, overshoots, settles) while a ring and six sparks fly out and fade.
 * Transform and opacity only, drawn around the glyph without taking space (no layout shift). It is deliberately
 * bouncier than the interface's springs (`bounce` 0.5, against the 0.3 ceiling of `motionTokens`): it is a
 * celebration, not a transition. Turning a ♥ off stays quiet (the fill just goes).
 */
const pop = { type: "spring", visualDuration: 0.38, bounce: 0.5 } as const;
const fly = { duration: 0.5, ease: [0.16, 1, 0.3, 1] } as const;
const SPARKS = [0, 60, 120, 180, 240, 300];

/** Fires the reward: bumps `burst` (unless motion is reduced) and taps the phone's haptics where they exist. */
export function useLikeBurst() {
  const [burst, setBurst] = useState(0);
  const celebrate = () => {
    if (!prefersReducedMotion()) setBurst((count) => count + 1);
    try {
      navigator.vibrate?.(10);
    } catch {
      // Some browsers throw without a user gesture or inside frames: the reward stays visual.
    }
  };
  return { burst, celebrate };
}

/**
 * The ♥ glyph: outline when off, filled with `heartColor` when on. Each new `burst` (from `useLikeBurst`) plays the
 * reward; a heart that arrives already liked (data loading, undo) never celebrates.
 */
export function LikeHeart({ liked, burst = 0, className }: { liked: boolean; burst?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("relative inline-grid shrink-0 place-items-center transition-colors duration-150", liked && heartColor, className)}>
      <motion.span
        key={`heart-${burst}`}
        className="grid place-items-center"
        initial={burst ? { scale: 0.55 } : false}
        animate={{ scale: 1 }}
        transition={pop}
      >
        <Heart className={cn("size-[1em] transition-[fill] duration-150", liked && "fill-current")} />
      </motion.span>
      {burst > 0 && liked && (
        <span key={`burst-${burst}`} className="pointer-events-none absolute inset-0">
          <motion.span
            className="absolute inset-[-0.15em] rounded-full border-[0.14em] border-current"
            initial={{ scale: 0.3, opacity: 0.9 }}
            animate={{ scale: 1.8, opacity: 0 }}
            transition={fly}
          />
          {SPARKS.map((angle, index) => {
            const radians = (angle * Math.PI) / 180;
            return (
              <motion.span
                key={angle}
                className="absolute left-1/2 top-1/2 -ml-[0.12em] -mt-[0.12em] size-[0.24em] rounded-full"
                style={{ background: index % 2 ? "var(--orange)" : "currentColor" }}
                initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                animate={{ x: `${Math.cos(radians) * 1.3}em`, y: `${Math.sin(radians) * 1.3}em`, scale: 0.2, opacity: 0 }}
                transition={{ ...fly, delay: 0.04 }}
              />
            );
          })}
        </span>
      )}
    </span>
  );
}

/**
 * Botão de ♥ (curtir, favoritar): `aria-pressed`, e ao ligar a recompensa do `LikeHeart` e um toque háptico. O
 * visual do botão vem de `className` (ex.: `buttonClass({ variant: "gray" })`); o texto ao lado, de `children`.
 */
export const LikeButton = forwardRef<
  HTMLButtonElement,
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> & {
    liked: boolean;
    onLikedChange: (liked: boolean) => void;
    heartClassName?: string;
  }
>(function LikeButton({ liked, onLikedChange, heartClassName, children, type = "button", onClick, ...props }, ref) {
  const { burst, celebrate } = useLikeBurst();
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={liked}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (!liked) celebrate();
        onLikedChange(!liked);
      }}
      {...props}
    >
      <LikeHeart liked={liked} burst={burst} className={heartClassName} />
      {children}
    </button>
  );
});
