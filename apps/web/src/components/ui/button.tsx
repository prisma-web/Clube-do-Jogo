"use client";

import { forwardRef } from "react";
import Link from "@/components/app-link";
import { cn } from "@/lib/utils";

export type ButtonVariant = "filled" | "tinted" | "gray" | "plain" | "destructive" | "glass";
export type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  filled: "ui-button-filled bg-accent-solid text-accent-fg hover:bg-accent-hover",
  tinted: "bg-accent-soft text-accent-text hover:bg-[color-mix(in_srgb,var(--accent)_26%,transparent)]",
  gray: "bg-fill-3 text-label hover:bg-fill-2",
  plain: "bg-transparent text-accent-text hover:bg-fill-4",
  destructive: "tone-negative tone-text bg-[color-mix(in_srgb,var(--red)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--red)_24%,transparent)]",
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
    "inline-flex shrink-0 select-none items-center justify-center rounded-button font-medium transition-[background-color,color,transform,opacity] duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[1.1em] [&_svg]:shrink-0",
    variants[variant],
    sizes[size],
    block && "w-full",
    className,
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Ocupa a largura toda (ações principais em sheets). */
  block?: boolean;
  /** Mostra um indicador e bloqueia envio duplicado. */
  loading?: boolean;
};

/** Botão HIG em cápsula. Variantes: filled · tinted · gray · plain · destructive · glass. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, loading, className, disabled, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, block, className })}
      {...props}
    >
      {loading && (
        <span aria-hidden className="size-[1em] animate-spin rounded-full border-2 border-current border-r-transparent" />
      )}
      {children}
    </button>
  );
});

/** Um link com a aparência de `Button`. */
export function ButtonLink({
  variant,
  size,
  block,
  className,
  ...props
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize; block?: boolean }) {
  return <Link className={buttonClass({ variant, size, block, className })} {...props} />;
}

type IconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Rótulo acessível obrigatório (o botão só tem ícone). */
  label: string;
  variant?: "gray" | "plain" | "tinted" | "glass" | "filled";
  size?: "sm" | "md";
};

/** Botão redondo só com ícone. O alvo de toque é sempre ≥ 44 pt, mesmo no tamanho `sm`. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "gray", size = "md", className, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "hit grid shrink-0 place-items-center rounded-button transition-[background-color,color,transform] duration-150 press:scale-[0.92] disabled:pointer-events-none disabled:opacity-40",
        size === "sm" ? "size-8 [&_svg]:size-4" : "size-11 [&_svg]:size-5",
        variant === "gray" && "bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label",
        variant === "plain" && "text-label-2 hover:bg-fill-4 hover:text-label",
        variant === "tinted" && "bg-accent-soft text-accent-text",
        variant === "filled" && "ui-button-filled bg-accent-solid text-accent-fg",
        variant === "glass" && "glass text-label",
        className,
      )}
      {...props}
    />
  );
});
