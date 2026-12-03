import { cn } from "@/lib/utils";

const tones = {
  quote: "bg-fill-3",
  theirs: "bg-[var(--surface-card,var(--bg-2))]",
  mine: "bg-[color-mix(in_srgb,var(--accent)_26%,var(--bg-2))]",
} as const;

export function Bubble({
  tone = "quote",
  className,
  ...props
}: React.ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return (
    <span
      className={cn("block min-w-0 rounded-[min(var(--r-card),1.125rem)] px-3 py-2", tones[tone], className)}
      {...props}
    />
  );
}
