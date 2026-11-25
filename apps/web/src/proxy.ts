import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { anonymousGate, apiGate } from "@/lib/rate-limit";
import { isPublicCatalogApi } from "@/lib/public-catalog";
import { bearerToken, createBearerClient } from "@/lib/supabase/bearer";
import { localDevelopment, loopbackHostHeader, previewDeviceHost } from "@/lib/local-preview";
export async function proxy(request: NextRequest) {
  if (
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_CATALOG_MVP === "true"
  ) {
    if (
      !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
        request.headers.get("host") || "",
      )
    )
      return new NextResponse(null, { status: 404 });
    if (!["127.0.0.1", "localhost", "[::1]"].includes(request.nextUrl.hostname))
      return new NextResponse(null, { status: 404 });
    // The studio's only write: synopsis review, re-checked (same-origin JSON) by the route.
    const synopsisReview =
      request.method === "POST" &&
      /^\/api\/local-catalog\/[a-f0-9-]{36}\/synopsis$/i.test(request.nextUrl.pathname);
    if (!synopsisReview && !["GET", "HEAD", "OPTIONS"].includes(request.method))
      return NextResponse.json(
        { error: "Este teste usa apenas dados locais no navegador." },
        { status: 405 },
      );
    const path = request.nextUrl.pathname;
    if (path.startsWith("/api/")) {
      if (
        path === "/api/local-catalog" ||
        path.startsWith("/api/local-catalog/")
      )
        return NextResponse.next();
      return NextResponse.json(
        { error: "API desabilitada no MVP local." },
        { status: 404 },
      );
    }
    const destinations: Record<string, string> = {
      "/": "catalog",
      "/jogos": "catalog",
      "/seus-jogos": "library",
      "/meus-jogos": "library",
      "/c/clube-do-jogo/jogo-do-mes": "club",
    };
    const detail = /^\/jogos\/([a-f0-9-]{36})$/i.exec(path);
    const destination =
      destinations[path] || (detail ? `game/${detail[1]}` : null);
    if (destination) {
      const url = request.nextUrl.clone();
      url.pathname = `/mvp/${destination}`;
      return NextResponse.rewrite(url);
    }
    if (
      path.startsWith("/mvp/") ||
      path.startsWith("/_next/") ||
      /\.(png|ico|svg|webmanifest|css|woff2)$/.test(path)
    )
      return NextResponse.next();
    return NextResponse.redirect(new URL("/jogos", request.url));
  }
  let response = NextResponse.next({ request });
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  // Native clients authenticate API calls with the Supabase access token instead of
  // cookies. Same rule as lib/supabase/server.ts: any Authorization header selects the
  // bearer identity (scheme case-insensitive) and never falls back to the cookie session.
  const authorization = request.headers.get("authorization");
  const token = bearerToken(authorization);
  const useBearer = isApi && authorization !== null;
  const db = useBearer
    ? createBearerClient(supabaseUrl, supabaseKey, authorization)
    : createServerClient(supabaseUrl, supabaseKey, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values) {
            values.forEach(({ name, value }) =>
              request.cookies.set(name, value),
            );
            response = NextResponse.next({ request });
            values.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      });
  if (
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    path !== "/api/billing/webhook"
  ) {
    const origin = request.headers.get("origin");
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (origin && origin !== request.nextUrl.origin && origin !== site)
      return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }
  if (
    isApi &&
    path !== "/api/health" &&
    !(path === "/api/product-update" && request.method === "GET") &&
    path !== "/api/billing/webhook" &&
    // The push worker is called by the scheduler and checks CRON_SECRET itself.
    path !== "/api/push/worker" &&
    !(path.startsWith("/api/invites/") && request.method === "GET")
  ) {
    const unauthorized = () =>
      NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    // A header that is present but not "Bearer <token>" is rejected, never ignored.
    if (useBearer && !token) return unauthorized();
    // Cached local artwork is not a catalog search: only this exact development-only GET (also a
    // local preview build, from the developer's own machine or preview device) avoids the search quota (members) and the per-address quota (signed out).
    const localMedia =
      localDevelopment() &&
      process.env.CATALOG_SOURCE === "local-file" &&
      request.method === "GET" &&
      (loopbackHostHeader(request.headers.get("host")) ||
        previewDeviceHost(request.headers.get("host"))) &&
      /^\/api\/local-catalog\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/(?:cover|screenshots\/[a-f0-9]{64})$/i.test(
        path,
      );
    // 1) Authenticity, locally. getClaims() verifies the JWT signature against the
    //    project's JWKS (cached per process for 10 min) and checks `exp`, with no Auth
    //    server round trip. PRODUCTION PREREQUISITE: the Supabase project must sign
    //    tokens with an asymmetric key (ES256/RS256, Dashboard > Auth > JWT signing
    //    keys). With the legacy HS256 secret, getClaims() falls back to GET /auth/v1/user
    //    on every call: still correct, just one round trip slower (as before).
    //    For cookie sessions it also refreshes an expired access token first.
    const { data: verified, error: claimsError } = await db.auth.getClaims(
      token ?? undefined,
    );
    if (claimsError || !verified?.claims?.sub) {
      // Signed out (no Authorization header and no valid cookie session): reading the catalog is
      // open to everyone (lib/public-catalog.ts), limited per client address in the database.
      // The development-only local artwork stays unlimited, as it is for members.
      if (useBearer || !(localMedia || isPublicCatalogApi(request.method, path))) return unauthorized();
      if (localMedia) return response;
      const limit = await anonymousGate(request.headers);
      if (limit === "limited")
        return NextResponse.json(
          { error: "Muitas solicitações. Tente novamente em um minuto." },
          { status: 429, headers: { "Retry-After": "60" } },
        );
      if (limit === "unavailable")
        return NextResponse.json(
          { error: "Entre na sua conta para ver o catálogo agora." },
          { status: 503 },
        );
      return response;
    }
    // 2) Revocation, MFA and rate limit in ONE database call. api_gate runs
    //    session_assured() (the session row still exists and is not past not_after, and
    //    the token is aal2 when the account has a verified factor; this replaces the
    //    revocation check getUser() used to provide) and consume_request_limit(bucket).
    //    It is evaluated from the database, so it covers bearer and cookie callers alike.
    //    Every query the handler makes is still filtered by the restrictive
    //    session_assurance RLS policy.
    const bucket = path.includes("billing")
      ? "checkout"
      : // Picture uploads (/api/media/*, /api/clubs/<id>/picture) share the image budget of notes.
        path.startsWith("/api/media/") || /^\/api\/clubs\/[^/]+\/picture$/.test(path)
        ? "notes"
      : path.includes("invites")
        ? "invite"
        : path.includes("push")
          ? "push"
          : "catalog";
    const gate = await apiGate(db, localMedia ? null : bucket);
    if (gate === "unauthenticated") return unauthorized();
    if (gate === "unassured")
      return NextResponse.json(
        {
          error:
            "Sua sessão expirou ou precisa de verificação. Entre novamente.",
        },
        { status: 403 },
      );
    if (gate === "limited")
      return NextResponse.json(
        { error: "Muitas solicitações. Tente novamente em um minuto." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
  }
  if (!isApi && process.env.NEXT_PUBLIC_SUPABASE_URL && authorization === null) {
    // Pages, RSC navigations and prefetches: only the /verificar redirect is decided
    // here, without network calls (JWT verified locally; factors read from the cookie
    // session as auth-js does). Data stays protected by RLS (session_assured()).
    const { data: verified } = await db.auth.getClaims();
    if (verified?.claims?.sub && path !== "/verificar" && !path.startsWith("/auth/")) {
      // The token was just verified, so reading the factor list from the cookie session
      // is intended; silence auth-js's per-request "insecure getSession" warning.
      (db.auth as unknown as { suppressGetSessionWarning: boolean }).suppressGetSessionWarning = true;
      const { data } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (data?.nextLevel === "aal2" && data.currentLevel !== "aal2") {
        const redirect = NextResponse.redirect(
          new URL(
            `/verificar?next=${encodeURIComponent(path + request.nextUrl.search)}`,
            request.url,
          ),
        );
        response.cookies
          .getAll()
          .forEach((cookie) => redirect.cookies.set(cookie));
        return redirect;
      }
    }
  }
  return response;
}
export const config = {
  matcher: [
    "/api/:path*",
    // Static files never need the session: icons, manifest, service worker, offline page.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|js|json|html|webmanifest|txt|xml|woff2?)$).*)",
  ],
};
