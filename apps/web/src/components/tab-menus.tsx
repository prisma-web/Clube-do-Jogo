"use client";

/**
 * The tabs' hold menus (`HoldList`, components/ui/hold-list.tsx) and the tab re-tap. A hold on a tab (phone) or a
 * right-click / the menu key on a sidebar item (desktop) opens the section's shortcuts as a short list above it
 * (slide up, let go on one); a tap still opens the tab as always. A list, not the wheel: the edge tabs leave a
 * wheel no room to slide toward the screen's side. A menu only goes somewhere or opens a sheet, never changes data:
 *  - **Clube**: the person's clubs (switching club in one gesture; the same section in the other club, as the clubs
 *    sheet does). With a single club: that club's pages (Clube, Votação, Encontros, Conversa, Ciclos).
 *  - **Explorar**: the page's orders (`?ordem=`), "Buscar" (`?buscar=1`, focuses the field) and "Filtros"
 *    (`?filtros=1`).
 *  - **Diário**: "Registrar" (the log sheet, from any screen) and the diary's four sections (`?aba=`).
 *  - **Atividade**: Notificações (with the unread count) and Amigos (`?aba=`).
 *  - **Perfil**: the profile, "Editar perfil", Listas, Favoritos and Ajustes.
 * On the desktop sidebar the clubs are already listed one by one: Clube has no menu there.
 *
 * Re-tap (`useTabRetap`), as on iOS: tapping the tab you are on scrolls its root page to the top (smoothly, so it
 * reads as the same page; Reduce Motion: at once); deeper inside the tab it goes back to the tab's root, at the top.
 */
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Flame,
  Heart,
  History,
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
import type { DiscoverSource } from "@/lib/types";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { ClubMark } from "./club/club-mark";
import { clubHref } from "./club-switcher";
import type { Club } from "./club-provider";
import { openGameSheet } from "./game/game-wheel";
import type { QuickItem, QuickMenu } from "./ui/hold-press";
import { useQuickMenu } from "./ui/quick-menu";
import { clubHomeHref, type Section } from "@/lib/sections";
import { prefersReducedMotion } from "@/lib/motion";
import { clientLocalDevelopment } from "@/lib/local-preview";

/** More than this many clubs: the list scrolls (it shows six rows at a time). */
const MAX_CLUBS = 12;

/** The local catalog preview has no ratings: no "Melhores notas" (as on the page). */
const localCatalogPreview =
  clientLocalDevelopment() && process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true";

const icon = (Icon: typeof BookOpen) => <Icon aria-hidden strokeWidth={2.1} />;

type MenuSpecs = Record<Section, () => QuickMenu | null>;

/** What each section's menu holds (read when it opens). */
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
  const [order] = usePersistentState<DiscoverSource>("discover:source:v2", "popular");
  const go = (to: string) => {
    if (`${window.location.pathname}${window.location.search}` !== to) router.push(to, { scroll: false });
  };

  return {
    clube: () => {
      if (!clubs.length) return null;
      if (clubs.length === 1) {
        const base = clubHomeHref(clubs[0].slug);
        const pages: QuickItem[] = [
          { key: base, label: clubs[0].name, short: "Clube", icon: <ClubMark club={clubs[0]} className="size-6 text-[0.5625rem]" /> },
          { key: `${base}/ranking`, label: "Votação", icon: icon(Trophy) },
          { key: `${base}/encontros`, label: "Encontros", icon: icon(CalendarDays) },
          { key: `${base}/conversa`, label: "Conversa", icon: icon(MessageCircle) },
          { key: `${base}/ciclos`, label: "Ciclos", icon: icon(History) },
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
        { key: "popular", label: "Populares", icon: icon(Flame) },
        ...(localCatalogPreview ? [] : [{ key: "rated", label: "Melhores notas", icon: icon(Star) }]),
        { key: "recent", label: "Lançamentos", icon: icon(Sparkles) },
        { key: "anticipated", label: "Anos futuros", icon: icon(CalendarClock) },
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

/**
 * Trigger props for every section's menu: the phone tab bar opens them with ↑ from the keyboard, the desktop sidebar
 * with the menu key / Shift+F10. (Two sets: a trigger tracks one element.)
 */
export function useTabMenus(specs: MenuSpecs, key: "ArrowUp" | "menu") {
  const clube = useQuickMenu(specs.clube, { key });
  const explorar = useQuickMenu(specs.explorar, { key });
  const diario = useQuickMenu(specs.diario, { key });
  const atividade = useQuickMenu(specs.atividade, { key });
  const perfil = useQuickMenu(specs.perfil, { key });
  return { clube, explorar, diario, atividade, perfil } satisfies Record<Section, unknown>;
}

/**
 * Click handler for a tab or sidebar link: the tab's root page scrolls to the top; a deeper page of the same tab
 * goes to the root, at the top. Other clicks (another tab, modifier keys) navigate as usual.
 */
export function useTabRetap() {
  const router = useRouter();
  const pathname = usePathname();
  const toTop = useRef<string | null>(null);

  // Arrived at the root from deeper inside the tab: it starts at the top.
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
