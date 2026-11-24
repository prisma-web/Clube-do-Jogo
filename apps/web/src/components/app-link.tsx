"use client";
import NextLink from "next/link";
import type { ComponentProps } from "react";
import { useClub } from "./club-context";
/**
 * Club screens linking to `/ranking` or `/jogo-do-mes` stay in the club being viewed. Game pages
 * are catalog (docs/phase3-redesign.md › Princípios): `/jogos/<id>` is never scoped to a club.
 */
export default function AppLink({
  href,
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
      href={
        typeof href === "string"
          ? scoped || href
          : { ...href, pathname: scoped }
      }
    />
  );
}
