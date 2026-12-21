"use client";

import { forwardRef } from "react";
import Link from "@/components/app-link";
import { brandPressCancel, brandPressDown, brandPressUp, brandStrike } from "@/lib/brand-press";
import { cn } from "@/lib/utils";

export type ButtonVariant = "filled" | "tinted" | "gray" | "plain" | "destructive" | "glass";
export type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  filled: "ui-button-filled",
  tinted: "ui-button-soft ui-button-tinted bg-accent-soft text-accent-text hover:bg-[color-mix(in_srgb,var(--accent)_26%,transparent)]",
  gray: "ui-button-soft bg-fill-3 text-label hover:bg-fill-2",
  plain: "bg-transparent text-accent-text hover:bg-fill-4",
  destructive: "ui-button-soft ui-button-destructive tone-negative tone-text bg-[color-mix(in_srgb,var(--red)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--red)_24%,transparent)]",
  glass: "glass text-label",
};

const sizes: Record<ButtonSize, string> = {
  sm: "hit h-8 gap-1.5 px-3.5 text-subhead",
  md: "h-11 gap-2 px-5 text-body font-semibold",
  lg: "h-[3.25rem] gap-2 px-6 text-headline",
};

export function buttonClass({
  variant = "filled",
  size = "md",
  block,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string } = {}) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center rounded-button font-medium transition-[background-color,color,transform,opacity] duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-70 [&_svg]:size-[1.1em] [&_svg]:shrink-0",
    variants[variant],
    sizes[size],
    block && "w-full",
    className,
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  loading?: boolean;
  onFullCharge?: () => void;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, loading, className, disabled, children, type = "button", onClick, onFullCharge, onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, onContextMenu, ...props },
  ref,
) {
  const look = disabled && !loading && variant !== "plain" ? "gray" : variant;
  const brand = (variant ?? "filled") === "filled" && !disabled && !loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-brand-press={brand || undefined}
      className={buttonClass({ variant: look, size, block, className: cn(brand && "relative [-webkit-touch-callout:none]", className) })}
      onClick={(event) => {
        const full = brand && brandStrike(event.currentTarget);
        if (full && onFullCharge) onFullCharge();
        else onClick?.(event);
      }}
      onPointerDown={(event) => {
        if (brand) brandPressDown(event);
        onPointerDown?.(event);
      }}
      onPointerUp={(event) => {
        brandPressUp(event);
        onPointerUp?.(event);
      }}
      onPointerCancel={(event) => {
        brandPressCancel(event);
        onPointerCancel?.(event);
      }}
      onContextMenu={(event) => {
        if (brand) event.preventDefault();
        onContextMenu?.(event);
      }}
      onPointerLeave={(event) => {
        brandPressCancel(event);
        onPointerLeave?.(event);
      }}
      {...props}
    >
      {brand && <span aria-hidden data-brand-shine className="pointer-events-none absolute inset-0 rounded-[inherit] bg-white opacity-0" />}
      {loading && (
        <span aria-hidden className="size-[1em] animate-spin rounded-full border-2 border-current border-r-transparent" />
      )}
      {children}
    </button>
  );
});

export function ButtonLink({
  variant,
  size,
  block,
  className,
  ...props
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize; block?: boolean }) {
  return <Link className={buttonClass({ variant, size, block, className })} {...props} />;
}

type IconLook = "gray" | "plain" | "tinted" | "glass" | "filled";

function iconButtonClass(look: IconLook, size: "sm" | "md", className?: string) {
  return cn(
    "hit grid shrink-0 place-items-center rounded-button transition-[background-color,color,transform] duration-150 press:scale-[0.92] disabled:pointer-events-none disabled:opacity-70",
    size === "sm" ? "size-8 [&_svg]:size-4" : "size-11 [&_svg]:size-5",
    look === "gray" && "bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label",
    look === "plain" && "text-label-2 hover:bg-fill-4 hover:text-label",
    look === "tinted" && "bg-accent-soft text-accent-text",
    look === "filled" && "ui-button-filled",
    look === "glass" && "glass text-label",
    className,
  );
}

type IconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  variant?: IconLook;
  size?: "sm" | "md";
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "gray", size = "md", className, type = "button", ...props },
  ref,
) {
  const look = props.disabled && variant === "filled" ? "gray" : variant;
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={iconButtonClass(look, size, className)}
      {...props}
    />
  );
});

export function IconLink({
  label,
  hint,
  variant = "plain",
  size = "md",
  className,
  ...props
}: React.ComponentProps<typeof Link> & { label: string; hint?: string; variant?: IconLook; size?: "sm" | "md" }) {
  return <Link aria-label={label} title={hint ?? label} className={iconButtonClass(variant, size, className)} {...props} />;
}
