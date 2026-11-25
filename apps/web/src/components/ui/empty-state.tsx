import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  message,
  action,
  className,
  compact,
}: {
  icon?: React.ReactNode;
  title: string;
  message?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex max-w-sm flex-col items-center text-center",
        compact ? "gap-1.5 py-8" : "gap-2 py-16",
        className,
      )}
    >
      {icon && <div className="mb-2 text-label-3 [&_svg]:size-11 [&_svg]:stroke-[1.5]">{icon}</div>}
      <h2 className="text-title3 text-label">{title}</h2>
      {message && <p className="text-subhead text-label-2">{message}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
