import { cn } from "@/lib/utils";

const tones = {
  quote: "bg-fill-3",
  theirs: "bg-bg-2",
  mine: "bg-[var(--bubble-mine)]",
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
