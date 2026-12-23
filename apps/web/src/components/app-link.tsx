"use client";
import NextLink from "next/link";
import { useCallback, type ComponentProps, type Ref } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { trackLink } from "@/lib/link-prefetch";
import { scrollToPageTop } from "@/lib/scroll-restoration";
import { useClub } from "./club-context";

function showTopOfSamePage(path: string | null | undefined) {
  if (!path) return;
  const target = new URL(path, window.location.href);
  if (target.pathname === window.location.pathname && !target.hash) scrollToPageTop();
}

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") return ref(value);
  if (ref) ref.current = value;
}

export default function AppLink({
  href,
  scroll,
  onNavigate,
  prefetch,
  ref,
  ...props
}: ComponentProps<typeof NextLink>) {
  const { club } = useClub();
  const router = useAppRouter();
  const path = typeof href === "string" ? href : href.pathname;
  const scoped =
    club && path && /^\/(ranking|jogo-do-mes)(?:[/?#]|$)/.test(path)
      ? `/c/${club.slug}${path}`
      : path;
  const onlyIntent = prefetch === false;
  const track = useCallback(
    (element: HTMLAnchorElement) => {
      const cleanup = setRef(ref, element);
      const untrack = scoped ? trackLink(element, scoped, router.prefetch, onlyIntent) : undefined;
      return () => {
        untrack?.();
        if (typeof cleanup === "function") cleanup();
        else setRef(ref, null);
      };
    },
    [onlyIntent, ref, router, scoped],
  );
  return (
    <NextLink
      {...props}
      ref={track}
      prefetch={false}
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
