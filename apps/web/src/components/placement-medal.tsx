import { cn } from "@/lib/utils";

export function PlacementMedal({ value, size = "md", className }: { value: number; size?: "sm" | "md"; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`${value}º lugar`}
      data-placement={value}
      className={cn(
        "placement-medal font-display tabular grid shrink-0 place-items-center rounded-button font-bold",
        size === "md" ? "h-11 min-w-11 px-2 text-title3" : "h-8 min-w-8 px-1 text-footnote",
        className,
      )}
    >
      {value}º
    </span>
  );
}
