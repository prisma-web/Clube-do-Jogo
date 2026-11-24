/** As cinco seções do app (abas no celular, sidebar no desktop). */
export type Section = "clube" | "explorar" | "diario" | "atividade" | "perfil";

/** Onde a aba Clube abre: o hub do clube (visão geral com ciclo, encontro, votação, ranking e conversa). */
export function clubHomeHref(slug: string) {
  return `/c/${slug}`;
}

/** A seção (aba) de uma rota. Rotas de clube contam como Clube, exceto o catálogo do clube (Explorar). */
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
