"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Heart,
  LibraryBig,
  ListOrdered,
  MessageCircle,
  NotebookPen,
  Pencil,
  Search,
  Settings,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
  UserRound,
  UsersRound,
} from "lucide-react";
import { discoverSourceLabels, exploreSource } from "@clube-do-jogo/domain";
import type { DiscoverSource } from "@/lib/types";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { ClubMark } from "./club/club-mark";
import { clubHref } from "./club-switcher";
import type { Club } from "./club-provider";
import { openGameSheet } from "./game/game-wheel";
import type { QuickItem, QuickMenu } from "./ui/hold-press";
import { useQuickMenu } from "./ui/quick-menu";
import { clubHomeHref, clubTabHref, type Section } from "@/lib/sections";
import { prefersReducedMotion } from "@/lib/motion";
import { clientLocalDevelopment } from "@/lib/local-preview";

const MAX_CLUBS = 12;

const localCatalogPreview =
  clientLocalDevelopment() && process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true";

const icon = (Icon: typeof BookOpen) => <Icon aria-hidden strokeWidth={2.1} />;

type MenuSpecs = Record<Section, () => QuickMenu | null>;

export function useTabMenuSpecs({
  clubs,
  current,
  userId,
  unread,
}: {
  clubs: Club[];
  current: Club | null;
  userId: string | null;
  unread: number;
}): MenuSpecs {
  const router = useRouter();
  const pathname = usePathname();
  const [savedOrder] = usePersistentState<DiscoverSource>("discover:source:v2", "recent");
  const order = exploreSource(savedOrder);
  const go = (to: string) => {
    if (`${window.location.pathname}${window.location.search}` !== to) router.push(to, { scroll: false });
  };

  return {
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
    explorar: () => ({
      title: "Explorar",
      items: [
        { key: "recent", label: discoverSourceLabels.recent, icon: icon(Sparkles) },
        ...(localCatalogPreview ? [] : [{ key: "rated", label: discoverSourceLabels.rated, icon: icon(Star) }]),
        { key: "anticipated", label: discoverSourceLabels.anticipated, icon: icon(CalendarClock) },
        { key: "buscar", label: "Buscar", icon: icon(Search) },
        { key: "filtros", label: "Filtros", icon: icon(SlidersHorizontal) },
      ].map((item) => ({ ...item, active: item.key === order })),
      onPick: (key) => go(key === "buscar" || key === "filtros" ? `/jogos?${key}=1` : `/jogos?ordem=${key}`),
    }),
    diario: () => ({
      title: "Diário",
      items: [
        { key: "log", label: "Registrar um jogo", short: "Registrar", icon: icon(NotebookPen) },
        { key: "/diario?aba=diario", label: "Diário", icon: icon(BookOpen) },
        { key: "/diario?aba=jogos", label: "Jogos", icon: icon(Shapes) },
        { key: "/diario?aba=listas", label: "Listas", icon: icon(ListOrdered) },
        { key: "/diario?aba=favoritos", label: "Favoritos", icon: icon(Heart) },
      ],
      onPick: (key) => (key === "log" ? openGameSheet("log", null) : go(key)),
    }),
    atividade: () => ({
      title: "Atividade",
      items: [
        {
          key: "/atividade?aba=notificacoes",
          label: "Notificações",
          hint: unread ? `${unread > 99 ? "99+" : unread} ${unread === 1 ? "nova" : "novas"}` : undefined,
          icon: icon(Bell),
        },
        { key: "/atividade?aba=amigos", label: "Amigos", icon: icon(UsersRound) },
      ],
      onPick: go,
    }),
    perfil: () => ({
      title: "Perfil",
      items: [
        { key: "/perfil", label: "Seu perfil", icon: icon(UserRound) },
        ...(userId
          ? [{ key: `/perfil?modal=edit-profile&item=${encodeURIComponent(userId)}`, label: "Editar perfil", icon: icon(Pencil) }]
          : []),
        { key: "/diario?aba=listas", label: "Suas listas", icon: icon(ListOrdered) },
        { key: "/diario?aba=favoritos", label: "Seus favoritos", icon: icon(Heart) },
        { key: "/conta", label: "Ajustes", icon: icon(Settings) },
      ],
      onPick: go,
    }),
  };
}

export function useTabMenus(specs: MenuSpecs, key: "ArrowUp" | "menu") {
  const clube = useQuickMenu(specs.clube, { key });
  const explorar = useQuickMenu(specs.explorar, { key });
  const diario = useQuickMenu(specs.diario, { key });
  const atividade = useQuickMenu(specs.atividade, { key });
  const perfil = useQuickMenu(specs.perfil, { key });
  return { clube, explorar, diario, atividade, perfil } satisfies Record<Section, unknown>;
}

export function useTabRetap() {
  const router = useRouter();
  const pathname = usePathname();
  const toTop = useRef<string | null>(null);

  useEffect(() => {
    if (toTop.current !== pathname) return;
    toTop.current = null;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  return (event: React.MouseEvent<HTMLAnchorElement>, href: string, inTab: boolean) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const root = href.split(/[?#]/)[0];
    if (pathname === root) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "instant" : "smooth" });
      return;
    }
    if (!inTab) return;
    event.preventDefault();
    toTop.current = root;
    router.push(href, { scroll: false });
  };
}
