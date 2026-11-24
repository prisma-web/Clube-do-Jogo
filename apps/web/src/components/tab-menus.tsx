"use client";

/**
 * The phone tab bar's hold menus (`HoldList`, components/ui/hold-list.tsx) and the tab re-tap. A hold on a tab opens
 * its shortcuts as a short list above the tab bar (slide up, let go on one); a tap still opens the tab as always.
 * A list, not the wheel: the edge tabs leave a wheel no room to slide toward the screen's side.
 * Only where a hold saves real steps, and a hold only goes
 * somewhere or opens a sheet, never changes data:
 *  - **Clube**: the person's clubs (switching club in one gesture; the same section in the other club, as the
 *    clubs sheet does). With a single club: that club's pages (Clube, Votação, Encontros, Conversa, Ciclos).
 *  - **Diário**: "Registrar" (the log sheet, from any screen) and the diary's four sections.
 * Not Explorar (its sort chips are on the page), Atividade (one list) or Perfil (the account menu is in the top
 * bar). The desktop sidebar already lists every club and section: no menus there.
 *
 * Re-tap (`useTabRetap`), as on iOS: tapping the tab you are on scrolls its root page to the top (smoothly, so it
 * reads as the same page; Reduce Motion: at once); deeper inside the tab it goes back to the tab's root, at the top.
 */
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, CalendarDays, Heart, History, ListOrdered, MessageCircle, NotebookPen, Shapes, Trophy } from "lucide-react";
import { ClubMark } from "./club/club-mark";
import { clubHref } from "./club-switcher";
import type { Club } from "./club-provider";
import { openGameSheet } from "./game/game-wheel";
import type { QuickItem } from "./ui/hold-press";
import { useQuickMenu } from "./ui/quick-menu";
import { clubHomeHref, type Section } from "@/lib/sections";
import { prefersReducedMotion } from "@/lib/motion";

/** More than this many clubs: the list scrolls (it shows six rows at a time). */
const MAX_CLUBS = 12;

const icon = (Icon: typeof BookOpen) => <Icon aria-hidden strokeWidth={2.1} />;

/** The hold-menu props for each tab that has one. */
export function useTabMenus(clubs: Club[], current: Club | null) {
  const router = useRouter();
  const pathname = usePathname();
  const go = (to: string) => {
    if (`${window.location.pathname}${window.location.search}` !== to) router.push(to, { scroll: false });
  };

  const clube = useQuickMenu(() => {
    if (!clubs.length) return null;
    if (clubs.length === 1) {
      const slug = clubs[0].slug;
      const base = clubHomeHref(slug);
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
  }, { key: "ArrowUp" });

  const diario = useQuickMenu(() => ({
    title: "Diário",
    items: [
      { key: "log", label: "Registrar um jogo", short: "Registrar", icon: icon(NotebookPen) },
      { key: "/diario?aba=diario", label: "Diário", icon: icon(BookOpen) },
      { key: "/diario?aba=jogos", label: "Jogos", icon: icon(Shapes) },
      { key: "/diario?aba=listas", label: "Listas", icon: icon(ListOrdered) },
      { key: "/diario?aba=favoritos", label: "Favoritos", icon: icon(Heart) },
    ],
    onPick: (key) => (key === "log" ? openGameSheet("log", null) : go(key)),
  }), { key: "ArrowUp" });

  return { clube, diario } satisfies Partial<Record<Section, unknown>>;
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
