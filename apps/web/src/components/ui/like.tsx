"use client";

import { forwardRef, useState } from "react";
import { motion } from "motion/react";
import { Heart } from "lucide-react";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export const heartColor = "text-[color-mix(in_srgb,var(--pink)_70%,var(--label))]";

const pop = { type: "spring", visualDuration: 0.38, bounce: 0.5 } as const;
const fly = { duration: 0.5, ease: [0.16, 1, 0.3, 1] } as const;
const SPARKS = [0, 60, 120, 180, 240, 300];

export function useLikeBurst() {
  const [burst, setBurst] = useState(0);
  const celebrate = () => {
    if (!prefersReducedMotion()) setBurst((count) => count + 1);
    try {
      navigator.vibrate?.(10);
    } catch {
    }
  };
  return { burst, celebrate };
}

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
