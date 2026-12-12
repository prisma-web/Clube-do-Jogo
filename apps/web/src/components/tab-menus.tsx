"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { tabMenu } from "@clube-do-jogo/domain";
import { useNav } from "@/hooks/use-nav-target";
import { replaceUrlInPage } from "@/hooks/use-url-state";
import {
  Bell,
  BookOpen,
  CalendarDays,
  House,
  LibraryBig,
  ListOrdered,
  MessageCircle,
  NotebookPen,
  Search,
  Shapes,
  Trophy,
  UsersRound,
} from "lucide-react";
import { ClubMark } from "./club/club-mark";
import { clubHref } from "./club-switcher";
import type { Club } from "./club-provider";
import { openRegistroSheet } from "./registros/registro-store";
import type { QuickItem, QuickMenu } from "./ui/hold-press";
import { useQuickMenu } from "./ui/quick-menu";
import { clubHomeHref, libraryHref, type Section } from "@/lib/sections";
import { prefersReducedMotion } from "@/lib/motion";
import { returnToPage, scrollToPageTop } from "@/lib/scroll-restoration";

const icon = (Icon: typeof BookOpen) => <Icon aria-hidden strokeWidth={2.1} />;

const fixedIcons: Record<string, ReactNode> = {
  "/inicio": icon(House),
  "/inicio?ver=amigos": icon(UsersRound),
  "/atividade": icon(Bell),
  "/jogos?buscar=1": icon(Search),
  "/jogos?em=listas": icon(ListOrdered),
  "/jogos?em=pessoas": icon(UsersRound),
  log: icon(NotebookPen),
  [libraryHref("jogos")]: icon(Shapes),
  [libraryHref("diario")]: icon(BookOpen),
  [libraryHref("listas")]: icon(ListOrdered),
};

function itemIcon(key: string, clubs: readonly Club[]): ReactNode {
  const club = clubs.find((candidate) => candidate.slug === key || clubHomeHref(candidate.slug) === key);
  if (club) return <ClubMark club={club} className="size-6 text-[0.5625rem]" />;
  if (key in fixedIcons) return fixedIcons[key];
  if (key.endsWith("?aba=votacao")) return icon(Trophy);
  if (key.endsWith("?aba=membros")) return icon(UsersRound);
  if (key.endsWith("?aba=estante")) return icon(LibraryBig);
  if (key.endsWith("/encontros")) return icon(CalendarDays);
  return icon(MessageCircle);
}

type MenuSpecs = Record<Section, () => QuickMenu | null>;

export function useTabMenuSpecs({
  clubs,
  current,
  unread,
}: {
  clubs: Club[];
  current: Club | null;
  unread: number;
}): MenuSpecs {
  const nav = useNav();
  const pathname = usePathname();
  const go = (to: string) => {
    if (to.split(/[?#]/)[0] !== window.location.pathname) return nav.push(to);
    scrollToPageTop();
    replaceUrlInPage(to);
  };

  const spec = (section: Section, onPick: (key: string) => void) => () => {
    const menu = tabMenu(section, { clubs, currentClubId: current?.id ?? null, unread });
    for (const { key } of menu?.items ?? []) {
      if (clubs.some((club) => club.slug === key)) nav.prefetch(clubHref(key, pathname));
      else if (key.startsWith("/")) nav.prefetch(key);
    }
    return menu && { title: menu.title, items: menu.items.map((item): QuickItem => ({ ...item, icon: itemIcon(item.key, clubs) })), onPick };
  };

  return {
    inicio: spec("inicio", go),
    clube: spec("clube", (key) => (clubs.some((club) => club.slug === key) ? go(clubHref(key, pathname)) : go(key))),
    buscar: spec("buscar", go),
    biblioteca: spec("biblioteca", (key) => (key === "log" ? openRegistroSheet({ kind: "pick" }) : go(key))),
  };
}

export function useTabMenus(specs: MenuSpecs, key: "ArrowUp" | "menu") {
  const inicio = useQuickMenu(specs.inicio, { key });
  const clube = useQuickMenu(specs.clube, { key });
  const buscar = useQuickMenu(specs.buscar, { key });
  const biblioteca = useQuickMenu(specs.biblioteca, { key });
  return { inicio, clube, buscar, biblioteca } satisfies Record<Section, unknown>;
}

export function useTabRetap() {
  const nav = useNav();
  const pathname = usePathname();

  return (event: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const root = href.split(/[?#]/)[0];
    if (pathname === root) {
      event.preventDefault();
      scrollToPageTop(prefersReducedMotion() ? "instant" : "smooth");
      return;
    }
    event.preventDefault();
    returnToPage(root);
    nav.push(root);
  };
}
