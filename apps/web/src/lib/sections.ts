export type Section = "clube" | "explorar" | "diario" | "atividade" | "perfil";

export const CLUB_TABS = ["agora", "votacao", "membros", "estante"] as const;
export type ClubTab = (typeof CLUB_TABS)[number];
export const clubTabLabels: Record<ClubTab, string> = {
  agora: "Agora",
  votacao: "Votação",
  membros: "Membros",
  estante: "Estante",
};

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

export function sectionOf(pathname: string): Section | null {
  if (/^\/c\/[^/]+\/jogos(\/|$)/.test(pathname) || /^\/jogos(\/|$)/.test(pathname)) return "explorar";
  if (pathname.startsWith("/c/") || pathname === "/clubes" || pathname === "/jogo-do-mes" || pathname === "/ranking" || pathname === "/goty-2026")
    return "clube";
  if (
    pathname === "/diario" ||
    pathname === "/seus-jogos" ||
    pathname === "/meus-jogos" ||
    /^\/listas(\/|$)/.test(pathname)
  )
    return "diario";
  if (pathname === "/atividade") return "atividade";
  if (pathname.startsWith("/perfil") || pathname === "/conta" || pathname.startsWith("/conta/") || pathname === "/configuracoes") return "perfil";
  return null;
}
