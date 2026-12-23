"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { holdTriggerClass } from "@/components/ui/hold-press";
import { tabPrefetch } from "@/lib/link-prefetch";
import { cn } from "@/lib/utils";

const itemClass =
  "relative grid w-[62px] justify-items-center gap-1 rounded-[14px] pb-[7px] pt-2 text-[11.5px] font-medium leading-tight transition-colors duration-100 hover:bg-fill-4 hover:text-label rail-wide:flex rail-wide:w-full rail-wide:items-center rail-wide:gap-3.5 rail-wide:px-3.5 rail-wide:py-2.5 rail-wide:text-subhead";

export function RailLink({
  icon: Icon,
  label,
  active,
  badge,
  className,
  href,
  ...props
}: { icon: LucideIcon; label: string; href: string; active?: boolean; badge?: React.ReactNode } & Omit<React.ComponentProps<typeof NextLink>, "href">) {
  const pathname = usePathname();
  return (
    <NextLink
      href={href}
      prefetch={tabPrefetch(href, pathname)}
      scroll={false}
      draggable={false}
      aria-current={active ? "page" : undefined}
      data-nav-active={active || undefined}
      {...props}
      className={cn(holdTriggerClass, itemClass, active ? "bg-fill-3 text-label" : "text-label-2", className)}
    >
      <Icon aria-hidden className="size-[22px] rail-wide:size-5" />
      <span className="rail-wide:flex-1">{label}</span>
      {badge}
    </NextLink>
  );
}
