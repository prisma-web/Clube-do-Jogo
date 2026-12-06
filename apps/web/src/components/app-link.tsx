"use client";
import NextLink from "next/link";
import type { ComponentProps } from "react";
import { scrollToPageTop } from "@/lib/scroll-restoration";
import { useClub } from "./club-context";

function showTopOfSamePage(path: string | null | undefined) {
  if (!path) return;
  const target = new URL(path, window.location.href);
  if (target.pathname === window.location.pathname && !target.hash) scrollToPageTop();
}

export default function AppLink({
  href,
  scroll,
  onNavigate,
  ...props
}: ComponentProps<typeof NextLink>) {
  const { club } = useClub();
  const path = typeof href === "string" ? href : href.pathname;
  const scoped =
    club && path && /^\/(ranking|jogo-do-mes)(?:[/?#]|$)/.test(path)
      ? `/c/${club.slug}${path}`
      : path;
  return (
    <NextLink
      {...props}
      scroll={false}
      onNavigate={(event) => {
        onNavigate?.(event);
        if (scroll !== false) showTopOfSamePage(typeof href === "string" ? href : href.pathname);
      }}
      href={
        typeof href === "string"
          ? scoped || href
          : { ...href, pathname: scoped }
      }
    />
  );
}
