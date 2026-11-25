export type Section = "clube" | "explorar" | "diario" | "atividade" | "perfil";

export function clubHomeHref(slug: string) {
  return `/c/${slug}`;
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
