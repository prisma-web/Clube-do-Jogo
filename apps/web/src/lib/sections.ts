/** As cinco seções do app (abas no celular, sidebar no desktop). */
export type Section = "clube" | "explorar" | "diario" | "atividade" | "perfil";

/** A seção (aba) de uma rota. Rotas de clube contam como Clube, exceto o catálogo do clube (Explorar). */
export function sectionOf(pathname: string): Section | null {
  if (/^\/c\/[^/]+\/jogos(\/|$)/.test(pathname) || /^\/jogos(\/|$)/.test(pathname)) return "explorar";
  if (pathname.startsWith("/c/") || pathname === "/clubes" || pathname === "/jogo-do-mes" || pathname === "/ranking")
    return "clube";
  if (pathname === "/diario" || pathname === "/seus-jogos" || pathname === "/meus-jogos") return "diario";
  if (pathname === "/atividade") return "atividade";
  if (pathname.startsWith("/perfil") || pathname === "/conta" || pathname === "/configuracoes") return "perfil";
  return null;
}
