"use client";
import NextLink from "next/link";
import type { ComponentProps } from "react";
import { useClub } from "./club-provider";
/** Preserve the selected club when existing game cards open details. Personal links stay global. */
export default function AppLink({
  href,
  ...props
}: ComponentProps<typeof NextLink>) {
  const { club } = useClub();
  const path = typeof href === "string" ? href : href.pathname;
  const scoped =
    club && path && /^\/(jogos|ranking|jogo-do-mes)(?:[/?#]|$)/.test(path)
      ? `/c/${club.slug}${path}`
      : path;
  return (
    <NextLink
      {...props}
      href={
        typeof href === "string"
          ? scoped || href
          : { ...href, pathname: scoped }
      }
    />
  );
}
