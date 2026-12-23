import { safeNext } from "@clube-do-jogo/domain";

export { authRedirectTarget, safeNext } from "@clube-do-jogo/domain";

export function loginReturnPath(
  location: Pick<Location, "pathname" | "search" | "hash">,
) {
  const next = new URLSearchParams(location.search).get("next");
  if (next) return /^\/entrar(?:[/?#]|$)/.test(safeNext(next)) ? "/inicio" : safeNext(next);
  if (location.pathname === "/entrar" || location.pathname === "/")
    return "/inicio";
  return safeNext(location.pathname + location.search + location.hash);
}

export function signInHref(path: string) {
  return `/entrar?next=${encodeURIComponent(path)}`;
}
