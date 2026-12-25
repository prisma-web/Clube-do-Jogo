import { NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { keysUnavailableResponse } from "@/lib/api-route";
import { anonymousGate, apiGate, apiGateLimit } from "@/lib/rate-limit";
import { carriesCredentials, catalogRewrite, isPublicCatalogApi } from "@/lib/public-catalog";
import { bearerToken, createBearerClient } from "@/lib/supabase/bearer";
import { localDevelopment, loopbackHostHeader, previewDeviceHost } from "@/lib/local-preview";
import { cfBackend } from "@/lib/cf-backend";
import { maintenanceResponse } from "@/lib/maintenance";
import { requestDatabase } from "@/lib/neon-server";
import { isShareImageApi } from "@/lib/share-preview/path";
import { isLinkPage, markLinkPath } from "@/lib/link-path";
import { requestIdentity, type RequestIdentity } from "@/lib/request-identity";

function catalogResponse(request: NextRequest, response: NextResponse, visitor: boolean) {
  const target = catalogRewrite(request.method, request.nextUrl, visitor);
  if (!target) return response;
  const rewrite = NextResponse.rewrite(target, { request });
  response.cookies.getAll().forEach((cookie) => rewrite.cookies.set(cookie));
  return rewrite;
}

export async function proxy(request: NextRequest, event?: Pick<NextFetchEvent, "waitUntil">) {
  const maintenance = maintenanceResponse(request.nextUrl.pathname);
  if (maintenance) return maintenance;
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
  markLinkPath(request.nextUrl, request.headers);
  let response = NextResponse.next({ request });
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  const authorization = request.headers.get("authorization");
  const token = bearerToken(authorization);
  const useBearer = isApi && authorization !== null;
  const supabase = cfBackend
    ? null
    : useBearer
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
    path !== "/api/push/worker" &&
    path !== "/api/explore/trending" &&
    path !== "/api/media/custom-covers" &&
    !isShareImageApi(request.method, path) &&
    !(path.startsWith("/api/invites/") && request.method === "GET")
  ) {
    const unauthorized = () =>
      NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    if (useBearer && !token) return unauthorized();
    const localMedia =
      localDevelopment() &&
      process.env.CATALOG_SOURCE === "local-file" &&
      request.method === "GET" &&
      (loopbackHostHeader(request.headers.get("host")) ||
        previewDeviceHost(request.headers.get("host"))) &&
      /^\/api\/local-catalog\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/(?:cover|screenshots\/[a-f0-9]{64})$/i.test(
        path,
      );
    let identity: RequestIdentity | null;
    try {
      identity = await requestIdentity(request.headers, supabase);
    } catch (error) {
      return keysUnavailableResponse(error);
    }
    if (!identity) {
      if (useBearer || !(localMedia || isPublicCatalogApi(request.method, path))) return unauthorized();
      if (localMedia) return response;
      const limit = await anonymousGate(request.headers, event && ((work) => event.waitUntil(work)));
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
      return catalogResponse(request, response, !carriesCredentials(request.headers) && !response.cookies.getAll().length);
    }
    const db = supabase ?? requestDatabase(identity.token);
    const gate = await apiGate(db, localMedia ? null : apiGateLimit(request.method, path), identity.userId);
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
  if (!isApi && supabase && process.env.NEXT_PUBLIC_SUPABASE_URL && authorization === null) {
    const { data: verified } = await supabase.auth.getClaims();
    if (verified?.claims?.sub && path !== "/verificar" && !path.startsWith("/auth/")) {
      (supabase.auth as unknown as { suppressGetSessionWarning: boolean }).suppressGetSessionWarning = true;
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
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
  if (!isApi && (request.method === "GET" || request.method === "HEAD") && isLinkPage(path)) {
    const { canonicalLinkRedirect } = await import("@/lib/link-redirect");
    const canonical = await canonicalLinkRedirect(request.nextUrl, request.headers, supabase);
    if (canonical) {
      const redirect = NextResponse.redirect(canonical, 308);
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }
  return isApi ? catalogResponse(request, response, false) : response;
}
export const config = {
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|js|json|html|webmanifest|txt|xml|woff2?)$).*)",
  ],
};
