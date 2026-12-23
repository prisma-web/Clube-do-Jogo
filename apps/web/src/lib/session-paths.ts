const BARE_ROUTES = ["/entrar", "/recuperar-senha", "/verificar"];

export function isBarePath(pathname: string): boolean {
  return BARE_ROUTES.includes(pathname) || /^\/(?:auth|convite|legal)\//.test(pathname);
}

export function isPublicBrowsePath(pathname: string): boolean {
  return (
    /^\/perfil\/[^/]+(?:\/(?:seguidores|seguindo|diario|resenhas|listas))?$/.test(pathname) ||
    /^\/(?:listas|novidades)\/[^/]+$/.test(pathname) ||
    pathname === "/inicio" ||
    pathname === "/sobre" ||
    pathname === "/jogos" ||
    /^\/jogos\/[^/]+$/.test(pathname)
  );
}

export function showsSessionRetry(pathname: string, member: boolean): boolean {
  if (pathname.startsWith("/convite/")) return member;
  return !isBarePath(pathname) && (member || !isPublicBrowsePath(pathname));
}
