const PROBE_ORIGIN = "https://clube.invalid";

export function safeNext(
  value: string | null | undefined,
  fallback = "/inicio",
) {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f\u007f]/.test(value)
  )
    return fallback;
  try {
    const url = new URL(value, PROBE_ORIGIN);
    if (url.origin !== PROBE_ORIGIN) return fallback;
    const path = url.pathname + url.search + url.hash;
    return path.startsWith("/") && !/^\/[/\\]/.test(path) ? path : fallback;
  } catch {
    return fallback;
  }
}

const AUTH_RETURN_ROUTES = new Set(["/auth/callback", "/auth/confirm"]);

export function authRedirectTarget(
  value: string | null | undefined,
  siteUrl: string,
  fallback: string,
) {
  if (!value) return fallback;
  let candidate = value;
  if (!value.startsWith("/")) {
    try {
      const url = new URL(value);
      if (url.origin !== new URL(siteUrl).origin) return fallback;
      candidate = url.pathname + url.search + url.hash;
    } catch {
      return fallback;
    }
  }
  const path = safeNext(candidate, fallback);
  const url = new URL(path, PROBE_ORIGIN);
  if (AUTH_RETURN_ROUTES.has(url.pathname))
    return safeNext(url.searchParams.get("next"), fallback);
  return url.pathname === "/" ? fallback : path;
}

export function loginReturnPath(
  location: Pick<Location, "pathname" | "search" | "hash">,
) {
  const next = new URLSearchParams(location.search).get("next");
  if (next) return safeNext(next);
  if (location.pathname === "/entrar" || location.pathname === "/")
    return "/inicio";
  return safeNext(location.pathname + location.search + location.hash);
}
