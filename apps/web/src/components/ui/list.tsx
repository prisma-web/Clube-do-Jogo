import { ChevronRight } from "lucide-react";
import Link from "@/components/app-link";
import { cn } from "@/lib/utils";

export function ListSection({
  title,
  footer,
  action,
  children,
  className,
}: {
  title?: React.ReactNode;
  footer?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      {(title || action) && (
        <div className="mb-1.5 flex min-h-6 items-end justify-between gap-3 px-4">
          {title && <h2 className="list-title">{title}</h2>}
          {action}
        </div>
      )}
      <div className="card overflow-hidden">
        <ul className="divide-y divide-separator [&>li]:min-w-0">{children}</ul>
      </div>
      {footer && <p className="list-note mt-1.5 px-4 text-footnote text-label-3">{footer}</p>}
    </section>
  );
}

type RowBase = {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  className?: string;
};

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  chevron,
  destructive,
  className,
  href,
  onClick,
  selected,
  aside,
}: RowBase & { href?: string; onClick?: () => void; selected?: boolean; aside?: React.ReactNode }) {
  const content = (
    <>
      {leading && <span className="flex shrink-0 items-center text-label-2">{leading}</span>}
      <span className="min-w-0 flex-1 py-2.5">
        <span className={cn("block truncate text-body", destructive ? "tone-negative tone-text" : "text-label")}>{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-subhead text-label-2">{subtitle}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-2 text-body text-label-2">{trailing}</span>}
      {(chevron ?? Boolean(href)) && <ChevronRight aria-hidden className="size-4 shrink-0 text-label-4" />}
    </>
  );
  const base = cn(
    "flex min-h-11 w-full items-center gap-3 px-4 text-left",
    subtitle && "min-h-[3.25rem]",
    className,
  );
  const interactive = "transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3 focus-visible:rounded-card";
  const withAside = aside ? "min-w-0 flex-1 pr-1" : undefined;
  const sideBySide = aside ? "flex items-center pr-2" : undefined;
  if (href)
    return (
      <li className={sideBySide}>
        <Link href={href} aria-current={selected ? "page" : undefined} className={cn(base, interactive, withAside)}>
          {content}
        </Link>
        {aside}
      </li>
    );
  if (onClick)
    return (
      <li className={sideBySide}>
        <button type="button" onClick={onClick} aria-pressed={selected} className={cn(base, interactive, withAside)}>
          {content}
        </button>
        {aside}
      </li>
    );
  return (
    <li className={cn(base, aside && "pr-2")}>
      {content}
      {aside}
    </li>
  );
}
