"use client";

import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/use-app-router";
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
  StickyNote,
  Trophy,
  UsersRound,
} from "lucide-react";
import { ClubMark } from "./club/club-mark";
import { clubHref } from "./club-switcher";
import type { Club } from "./club-provider";
import { openRegistroSheet } from "./registros/registro-store";
import type { QuickItem, QuickMenu } from "./ui/hold-press";
import { useQuickMenu } from "./ui/quick-menu";
import { clubHomeHref, clubTabHref, type Section } from "@/lib/sections";
import { prefersReducedMotion } from "@/lib/motion";
import { returnToPage, scrollToPageTop } from "@/lib/scroll-restoration";

const MAX_CLUBS = 12;

const icon = (Icon: typeof BookOpen) => <Icon aria-hidden strokeWidth={2.1} />;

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
  const router = useAppRouter();
  const pathname = usePathname();
  const go = (to: string) => {
    if (to.split("?")[0] === window.location.pathname && !to.includes("modal=")) scrollToPageTop();
    if (`${window.location.pathname}${window.location.search}` !== to) router.push(to, { scroll: false });
  };

  return {
    inicio: () => ({
      title: "Início",
      items: [
        { key: "/inicio", label: "Todos", icon: icon(House) },
        { key: "/inicio?ver=amigos", label: "Amigos", icon: icon(UsersRound) },
        {
          key: "/atividade",
          label: "Notificações",
          hint: unread ? `${unread > 99 ? "99+" : unread} ${unread === 1 ? "nova" : "novas"}` : undefined,
          icon: icon(Bell),
        },
      ],
      onPick: go,
    }),
    clube: () => {
      if (!clubs.length) return null;
      if (clubs.length === 1) {
        const { slug } = clubs[0];
        const base = clubHomeHref(slug);
        const pages: QuickItem[] = [
          { key: base, label: clubs[0].name, short: "Clube", icon: <ClubMark club={clubs[0]} className="size-6 text-[0.5625rem]" /> },
          { key: clubTabHref(slug, "votacao"), label: "Votação", icon: icon(Trophy) },
          { key: clubTabHref(slug, "membros"), label: "Membros", icon: icon(UsersRound) },
          { key: clubTabHref(slug, "estante"), label: "Estante", icon: icon(LibraryBig) },
          { key: `${base}/encontros`, label: "Encontros", icon: icon(CalendarDays) },
          { key: `${base}/conversa`, label: "Conversa", icon: icon(MessageCircle) },
        ];
        return { title: clubs[0].name, items: pages, onPick: go };
      }
      return {
        title: "Seus clubes",
        items: clubs.slice(0, MAX_CLUBS).map((club) => ({
          key: club.slug,
          label: club.name,
          icon: <ClubMark club={club} className="size-6 text-[0.5625rem]" />,
          active: club.id === current?.id,
        })),
        onPick: (slug) => go(clubHref(slug, pathname)),
      };
    },
    buscar: () => ({
      title: "Buscar",
      items: [
        { key: "/jogos?buscar=1", label: "Buscar", icon: icon(Search) },
        { key: "/jogos?em=listas", label: "Listas", icon: icon(ListOrdered) },
        { key: "/jogos?em=pessoas", label: "Pessoas", icon: icon(UsersRound) },
      ],
      onPick: go,
    }),
    biblioteca: () => ({
      title: "Biblioteca",
      items: [
        { key: "log", label: "Registrar um jogo", short: "Registrar", icon: icon(NotebookPen) },
        { key: "/biblioteca/jogos", label: "Jogos", icon: icon(Shapes) },
        { key: "/biblioteca/diario", label: "Diário", icon: icon(BookOpen) },
        { key: "/biblioteca/listas", label: "Listas", icon: icon(ListOrdered) },
        { key: "/biblioteca/anotacoes", label: "Anotações", icon: icon(StickyNote) },
      ],
      onPick: (key) => (key === "log" ? openRegistroSheet({ kind: "pick" }) : go(key)),
    }),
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
  const router = useAppRouter();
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
    router.push(root, { scroll: false });
  };
}
