import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { rateLimit } from "@/lib/rate-limit";
import { createBearerClient } from "@/lib/supabase/bearer";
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
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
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
  // Native clients authenticate API calls with the Supabase access token instead of cookies.
  const authorization = request.headers.get("authorization");
  const db =
    authorization?.startsWith("Bearer ") &&
    request.nextUrl.pathname.startsWith("/api/")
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
  if (["/ranking", "/jogo-do-mes", "/admin"].includes(request.nextUrl.pathname))
    return NextResponse.redirect(new URL("/clubes", request.url));
  if (
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    request.nextUrl.pathname !== "/api/billing/webhook"
  ) {
    const origin = request.headers.get("origin");
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (origin && origin !== request.nextUrl.origin && origin !== site)
      return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  if (
    isApi &&
    path !== "/api/health" &&
    path !== "/api/billing/webhook" &&
    // The push worker is called by the scheduler and checks CRON_SECRET itself.
    path !== "/api/push/worker" &&
    !(path.startsWith("/api/invites/") && request.method === "GET")
  ) {
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user)
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    const { data: assured, error: sessionError } =
      await db.rpc("session_assured");
    if (sessionError || !assured)
      return NextResponse.json(
        {
          error:
            "Sua sessão expirou ou precisa de verificação. Entre novamente.",
        },
        { status: 403 },
      );
    // session_assured already enforces aal2 for accounts with a verified factor; the
    // client-side check below needs a cookie session, which bearer callers do not have.
    const { data: aal, error } = authorization?.startsWith("Bearer ")
      ? { data: null, error: null }
      : await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2"))
      return NextResponse.json(
        { error: "Verifique seu autenticador." },
        { status: 403 },
      );
    const bucket = path.includes("billing")
      ? "checkout"
      : path.includes("invites")
        ? "invite"
        : path.includes("push")
          ? "push"
          : "catalog";
    // Cached local artwork is not a catalog search. Authentication/session assurance
    // above still apply; only this exact development-only GET avoids the search quota.
    const localMedia =
      process.env.NODE_ENV === "development" &&
      process.env.CATALOG_SOURCE === "local-file" &&
      request.method === "GET" &&
      /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
        request.headers.get("host") || "",
      ) &&
      /^\/api\/local-catalog\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/(?:cover|screenshots\/[a-f0-9]{64})$/i.test(
        path,
      );
    if (!localMedia && !(await rateLimit(db, bucket)))
      return NextResponse.json(
        { error: "Muitas solicitações. Tente novamente em um minuto." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
  }
  if (!isApi && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const {
      data: { user },
    } = await db.auth.getUser();
    if (user && path !== "/verificar" && !path.startsWith("/auth/")) {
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
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|webp|js|json|html)$).*)",
  ],
};
