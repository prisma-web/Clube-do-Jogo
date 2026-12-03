import { CLUB_TABS, type ClubTab } from "@clube-do-jogo/domain";

export type Section = "inicio" | "clube" | "buscar" | "biblioteca";

export function clubHomeHref(slug: string) {
  return `/c/${slug}`;
}

export function clubTabHref(slug: string, tab: ClubTab) {
  return tab === "agora" ? clubHomeHref(slug) : `${clubHomeHref(slug)}?aba=${tab}`;
}

export function isClubTab(value: string | null | undefined): value is ClubTab {
  return CLUB_TABS.includes(value as ClubTab);
}

export function isClubHome(pathname: string) {
  return /^\/c\/[^/]+\/?$/.test(pathname);
}

const MAIN_SCREENS = new Set(["/inicio", "/clubes", "/jogos", "/biblioteca"]);

export function isMainScreen(pathname: string) {
  return MAIN_SCREENS.has(pathname) || isClubHome(pathname);
}

export function showsPhoneTabBar(pathname: string) {
  return isMainScreen(pathname) || /^\/(jogos|listas|perfil)\/[^/]+$/.test(pathname);
}

export function sectionOf(pathname: string): Section | null {
  if (/^\/c\/[^/]+\/jogos(\/|$)/.test(pathname) || /^\/jogos(\/|$)/.test(pathname)) return "buscar";
  if (pathname.startsWith("/c/") || pathname === "/clubes" || pathname === "/jogo-do-mes" || pathname === "/ranking") return "clube";
  if (/^\/(biblioteca|listas)(\/|$)/.test(pathname)) return "biblioteca";
  if (/^\/(inicio|novidades|goty-2026)(\/|$)/.test(pathname)) return "inicio";
  return null;
}

const DIARY_TAB_PAGES: Record<string, string> = {
  jogos: "/biblioteca/jogos",
  favoritos: "/biblioteca/jogos",
  listas: "/biblioteca/listas",
};

export function libraryHrefForDiaryTab(tab: string | null | undefined) {
  return DIARY_TAB_PAGES[tab ?? ""] ?? "/biblioteca/diario";
}
