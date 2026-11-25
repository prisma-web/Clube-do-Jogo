import { cn } from "@/lib/utils";

export function Badge({
  count,
  dot,
  tone = "alert",
  className,
  label,
  children,
}: {
  count?: number;
  dot?: boolean;
  tone?: "alert" | "accent" | "neutral";
  className?: string;
  label?: string;
  children?: React.ReactNode;
}) {
  if (!children && !dot && !count) return null;
  const toneClass =
    tone === "alert"
      ? "bg-sys-red-solid text-white"
      : tone === "accent"
        ? "bg-accent-solid text-accent-fg"
        : "bg-fill-2 text-label-2";
  if (dot)
    return <span role={label ? "img" : undefined} aria-label={label} className={cn("inline-block size-2.5 rounded-full", toneClass, className)} />;
  return (
    <span
      aria-label={label}
      className={cn(
        "inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-caption2 font-semibold tabular",
        toneClass,
        className,
      )}
    >
      {children ?? (count! > 99 ? "99+" : count)}
    </span>
  );
}
