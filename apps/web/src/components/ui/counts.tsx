import { cn } from "@/lib/utils";

export type Count = { value: number | string; label: string };

export function Counts({
  items,
  align = "start",
  className,
}: {
  items: readonly Count[];
  align?: "start" | "center";
  className?: string;
}) {
  const shown = items.filter((item) => item.value !== 0);
  if (!shown.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-x-5 gap-y-1", className)}>
      {shown.map((item) => (
        <span key={item.label} className={cn("flex flex-col", align === "center" && "items-center text-center")}>
          <span className="tabular text-headline text-label">{item.value}</span>{" "}
          <span className="whitespace-nowrap text-caption text-label-2">{item.label}</span>
        </span>
      ))}
    </span>
  );
}
