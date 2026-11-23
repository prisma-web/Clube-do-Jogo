const PROBE_ORIGIN = "https://clube.invalid";

/**
 * Returns a same-site path that is safe to hand to `location.assign` or to append to the site
 * origin, or `fallback`.
 *
 * The normalised result is checked as well as the input: dot segments such as `/.//evil.com`,
 * `/..//evil.com` or `/%2e//evil.com` normalise to the pathname `//evil.com`, which a browser
 * resolves as a protocol-relative URL on another origin.
 */
export function safeNext(
  value: string | null | undefined,
  fallback = "/clubes",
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

/**
 * Resolves the destination carried by an e-mail link. Supabase templates pass `{{ .RedirectTo }}`,
 * an absolute URL that is usually our own `/auth/callback?next=…`, while app links pass a plain path.
 * Anything that is not on `siteUrl`, or that only points at the site root, yields `fallback`.
 */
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

/**
 * Where a sign-in started from: the `next` parameter of `/entrar`, or the protected page the login
 * form was rendered on in place of its content.
 */
export function loginReturnPath(
  location: Pick<Location, "pathname" | "search" | "hash">,
) {
  const next = new URLSearchParams(location.search).get("next");
  if (next) return safeNext(next);
  if (location.pathname === "/entrar" || location.pathname === "/")
    return "/clubes";
  return safeNext(location.pathname + location.search + location.hash);
}
