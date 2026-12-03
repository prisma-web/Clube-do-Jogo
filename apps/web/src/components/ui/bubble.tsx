import { cn } from "@/lib/utils";

export function Bubble({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("block min-w-0 rounded-[max(0px,calc(var(--r-card)-0.25rem))] bg-fill-3 px-3 py-2", className)}
      {...props}
    />
  );
}
